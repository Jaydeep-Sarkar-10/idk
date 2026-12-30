import threading
import time
from django.core.cache import cache

PRESENCE_KEY_PREFIX = 'chat_presence_v1:'
PRESENCE_TTL_SECONDS = 90

_lock = threading.Lock()


def _prune(channels, now):
    cutoff = now - PRESENCE_TTL_SECONDS
    return {ch: ts for ch, ts in channels.items() if ts >= cutoff}


def _cache_key(user_id):
    return f"{PRESENCE_KEY_PREFIX}{int(user_id)}"


def mark_connected(user_id, channel_name):
    if not user_id or not channel_name:
        return
    now = time.time()
    key = _cache_key(user_id)
    with _lock:
        current = cache.get(key) or {}
        if not isinstance(current, dict):
            current = {}
        active = _prune(current, now)
        active[channel_name] = now
        cache.set(key, active, timeout=PRESENCE_TTL_SECONDS + 30)


def touch_connection(user_id, channel_name):
    mark_connected(user_id, channel_name)


def mark_disconnected(user_id, channel_name):
    """
    Removes `channel_name` from the user's active presence map.
    Returns True if the user still has at least one other active connection.
    """
    if not user_id or not channel_name:
        return False
    now = time.time()
    key = _cache_key(user_id)
    with _lock:
        current = cache.get(key) or {}
        if not isinstance(current, dict):
            cache.delete(key)
            return False
        current.pop(channel_name, None)
        active = _prune(current, now)
        if active:
            cache.set(key, active, timeout=PRESENCE_TTL_SECONDS + 30)
            return True
        cache.delete(key)
        return False


def is_user_online(user_id):
    if not user_id:
        return False
    now = time.time()
    key = _cache_key(user_id)
    current = cache.get(key)
    if not isinstance(current, dict) or not current:
        return False
    active = _prune(current, now)
    if len(active) != len(current):
        with _lock:
            if active:
                cache.set(key, active, timeout=PRESENCE_TTL_SECONDS + 30)
            else:
                cache.delete(key)
    return bool(active)


def get_online_user_ids(user_ids):
    return [int(uid) for uid in set(user_ids) if uid and is_user_online(uid)]
