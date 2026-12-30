import logging
import time
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from accounts.agreement_service import has_accepted_current_legal_agreements
from notifications.services import notify_chat_message_persisted
from .models import Conversation, Message
from .presence import (
    get_online_user_ids,
    mark_connected,
    mark_disconnected,
    touch_connection,
)

logger = logging.getLogger(__name__)
User = get_user_model()


class ChatConsumer(AsyncJsonWebsocketConsumer):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.user = None
        self.auth_version = None
        self.conversation_id = None
        self.room_group_name = None
        self.participant_ids = []
        self.presence_subscribed = False
        self.last_message_time = 0.0
        self.message_count_window = 0
        self.window_start_time = 0.0

    async def connect(self):
        self.user = self.scope.get('user')

        # 1. Reject unauthenticated users immediately before accepting
        if not self.user or not self.user.is_authenticated:
            await self.close(code=4001)
            return

        self.auth_version = self.scope.get('auth_version') or getattr(self.user, 'auth_version', 1)

        # 2. Extract conversation ID from URL route
        raw_conv_id = self.scope.get('url_route', {}).get('kwargs', {}).get('conversation_id')
        try:
            self.conversation_id = int(raw_conv_id)
        except (TypeError, ValueError):
            await self.close(code=4000)
            return

        # 3. Check conversation membership, active session version, and DB-backed verification
        participant_ids = await self._get_member_participants(
            self.conversation_id,
            self.user.id,
            self.auth_version,
        )
        if not participant_ids:
            await self.close(code=4003)
            return

        # 4. Join group, record presence, and accept connection
        self.participant_ids = participant_ids
        self.room_group_name = f"chat_{self.conversation_id}"
        await self.channel_layer.group_add(
            self.room_group_name,
            self.channel_name
        )
        await self.accept()
        await database_sync_to_async(mark_connected)(self.user.id, self.channel_name)
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'user_presence',
                'user_id': self.user.id,
                'is_online': True,
            }
        )

    async def disconnect(self, close_code):
        if self.user and self.user.is_authenticated and self.room_group_name:
            still_online = await database_sync_to_async(mark_disconnected)(
                self.user.id,
                self.channel_name,
            )
            if not still_online:
                await self.channel_layer.group_send(
                    self.room_group_name,
                    {
                        'type': 'user_presence',
                        'user_id': self.user.id,
                        'is_online': False,
                    }
                )
        if self.room_group_name:
            await self.channel_layer.group_discard(
                self.room_group_name,
                self.channel_name
            )

    async def receive(self, text_data=None, bytes_data=None, **kwargs):
        if bytes_data is not None:
            await self.send_json({'type': 'error', 'error': 'Binary WebSocket messages are not supported.'})
            return
        if text_data is not None and len(text_data.encode('utf-8')) > 16384:
            await self.send_json({'type': 'error', 'error': 'Incoming payload exceeds maximum allowed size.'})
            return
        await super().receive(text_data=text_data, bytes_data=bytes_data, **kwargs)

    async def receive_json(self, content):
        if not isinstance(content, dict):
            await self.send_json({'type': 'error', 'error': 'Invalid message payload format.'})
            return
        if not self.user or not self.user.is_authenticated:
            await self.send_json({'type': 'error', 'error': 'Unauthorized'})
            await self.close(code=4001)
            return

        msg_type = content.get('type')
        if msg_type in ('presence_subscribe', 'presence_ping'):
            if msg_type == 'presence_subscribe':
                self.presence_subscribed = True
            await database_sync_to_async(touch_connection)(self.user.id, self.channel_name)
            if self.presence_subscribed:
                online_ids = await database_sync_to_async(get_online_user_ids)(self.participant_ids)
                await self.send_json({
                    'type': 'presence_snapshot',
                    'online_user_ids': online_ids,
                })
            return

        # Basic rate limiting: maximum 5 messages per 2-second window
        now = time.time()
        if now - self.window_start_time > 2.0:
            self.window_start_time = now
            self.message_count_window = 1
        else:
            self.message_count_window += 1
            if self.message_count_window > 5:
                await self.send_json({
                    'type': 'error',
                    'error': 'Rate limit exceeded. Please wait a moment before sending more messages.'
                })
                return

        # Extract message text (accept either 'content' or 'message')
        text = content.get('content')
        if text is None:
            text = content.get('message')

        if not text or not isinstance(text, str):
            await self.send_json({
                'type': 'error',
                'error': 'Message content cannot be empty.'
            })
            return

        clean_text = text.strip()
        if not clean_text:
            await self.send_json({
                'type': 'error',
                'error': 'Message content cannot be empty.'
            })
            return

        if len(clean_text) > 2000:
            await self.send_json({
                'type': 'error',
                'error': 'Message exceeds maximum length of 2000 characters.'
            })
            return

        # Save message in PostgreSQL (re-checking active session version & verified status in DB)
        status_flag, saved_msg = await self._save_message(
            self.conversation_id,
            self.user.id,
            clean_text,
            self.auth_version,
        )
        if status_flag == 'session_revoked':
            await self.send_json({
                'type': 'error',
                'code': 'session_revoked',
                'error': 'Your session has expired after a security change. Please log in again.'
            })
            await self.close(code=4001)
            return
        if status_flag == 'legal_agreement_required':
            await self.send_json({
                'type': 'error',
                'code': 'legal_agreement_required',
                'error': 'Please review and accept the current Terms of Service and Privacy Policy to continue.'
            })
            await self.close(code=4003)
            return
        if status_flag == 'not_verified':
            await self.send_json({
                'type': 'error',
                'code': 'student_verification_required',
                'error': 'Please verify your university email to continue.'
            })
            await self.close(code=4003)
            return
        if status_flag != 'ok' or not saved_msg:
            await self.send_json({
                'type': 'error',
                'error': 'Unable to save message. Conversation access denied or inactive.'
            })
            return

        # Broadcast the saved message to all participants in this conversation group
        await self.channel_layer.group_send(
            self.room_group_name,
            {
                'type': 'chat_message',
                'message': saved_msg
            }
        )

    async def user_presence(self, event):
        """
        Forward online/offline presence transitions to clients that subscribed.
        """
        if not self.presence_subscribed:
            return
        await self.send_json({
            'type': 'presence',
            'user_id': event['user_id'],
            'is_online': bool(event['is_online']),
        })

    async def chat_message(self, event):
        """
        Handler for messages broadcasted to the conversation group.
        Verifies this socket's auth_version hasn't been revoked before delivering private messages.
        """
        if not await self._is_session_active(self.user.id, self.auth_version):
            await self.close(code=4001)
            return
        await self.send_json({
            'type': 'chat_message',
            'message': event['message']
        })

    @database_sync_to_async
    def _is_session_active(self, user_id, expected_auth_version):
        if expected_auth_version is None:
            return False
        user = User.objects.filter(
            id=user_id,
            is_active=True,
            is_student_verified=True,
            university__is_active=True,
            auth_version=expected_auth_version,
        ).first()
        return bool(user and has_accepted_current_legal_agreements(user))

    @database_sync_to_async
    def _get_member_participants(self, conversation_id, user_id, expected_auth_version=None):
        try:
            filters = {
                'id': user_id,
                'is_active': True,
                'is_student_verified': True,
                'university__is_active': True,
            }
            if expected_auth_version is not None:
                filters['auth_version'] = expected_auth_version
            user = User.objects.filter(**filters).first()
            if not user or not has_accepted_current_legal_agreements(user):
                return None
            conv = Conversation.objects.get(id=conversation_id)
            if conv.buyer_id != user_id and conv.seller_id != user_id:
                return None
            return [conv.buyer_id, conv.seller_id]
        except Conversation.DoesNotExist:
            return None

    @database_sync_to_async
    def _save_message(self, conversation_id, user_id, content, expected_auth_version=None):
        try:
            user = User.objects.select_related('university').filter(id=user_id, is_active=True).first()
            if not user:
                return 'session_revoked', None
            if expected_auth_version is not None and user.auth_version != expected_auth_version:
                return 'session_revoked', None
            if not has_accepted_current_legal_agreements(user):
                return 'legal_agreement_required', None
            if not user.is_student_verified or not user.university_id or not user.university.is_active:
                return 'not_verified', None

            with transaction.atomic():
                conv = Conversation.objects.get(id=conversation_id)
                if conv.buyer_id != user_id and conv.seller_id != user_id:
                    return 'denied', None

                msg = Message.objects.create(
                    conversation=conv,
                    sender_id=user_id,
                    content=content
                )
                conv.updated_at = timezone.now()
                conv.save(update_fields=['updated_at'])

                payload = {
                    'id': msg.id,
                    'conversation_id': conv.id,
                    'sender_id': msg.sender_id,
                    'sender_username': msg.sender.username,
                    'content': msg.content,
                    'is_read': msg.is_read,
                    'created_at': msg.created_at.isoformat()
                }

            # Persist notification outside the message commit so notification errors never corrupt chat
            try:
                notify_chat_message_persisted(
                    conversation_id=conv.id,
                    sender_id=user_id,
                )
            except Exception:
                logger.exception('Failed to create notification for conversation %s message %s', conv.id, msg.id)

            return 'ok', payload
        except Exception:
            return 'denied', None
