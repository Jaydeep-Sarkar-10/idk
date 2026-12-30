import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { chatAPI } from '../../api/chat';
import { Button } from '../../components/common/Button';
import {
  MessageSquare,
  SendHorizontal,
  ArrowLeft,
  Search,
  Plus,
  AlertCircle,
  Tag,
  Check,
  CheckCheck,
  X,
  RefreshCw,
} from 'lucide-react';
import './Chat.css';

export default function Chat() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [errorConversations, setErrorConversations] = useState(null);

  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState(null);

  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [wsStatus, setWsStatus] = useState('disconnected');
  const [presenceMap, setPresenceMap] = useState({});
  const [searchFilter, setSearchFilter] = useState('');

  // Modal for initiating new conversation with student ID
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatUserId, setNewChatUserId] = useState('');
  const [newChatLoading, setNewChatLoading] = useState(false);
  const [newChatError, setNewChatError] = useState(null);
  const [brokenThumbUrls, setBrokenThumbUrls] = useState({});

  const wsRef = useRef(null);
  const activeOtherUserIdRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const presenceIntervalRef = useRef(null);
  const reconnectAttemptsRef = useRef(0);
  const messagesEndRef = useRef(null);
  const newChatDialogRef = useRef(null);

  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, []);

  useEffect(() => {
    scrollToBottom(false);
  }, [messages, scrollToBottom]);

  // Manage native <dialog> for New Chat modal
  useEffect(() => {
    const dialog = newChatDialogRef.current;
    if (!dialog) return;
    if (showNewChatModal && !dialog.open) {
      dialog.showModal();
    } else if (!showNewChatModal && dialog.open) {
      dialog.close();
    }
  }, [showNewChatModal]);

  // 1. Fetch conversations on load
  const loadConversations = useCallback(
    async (selectConvId = null) => {
      try {
        setLoadingConversations(true);
        setErrorConversations(null);
        const data = await chatAPI.getConversations();
        setConversations(data);
        setPresenceMap((prev) => {
          const next = { ...prev };
          data.forEach((c) => {
            if (c.other_user?.id != null && typeof c.other_user.is_online === 'boolean') {
              next[c.other_user.id] = c.other_user.is_online;
            }
          });
          return next;
        });

        const targetId = selectConvId || searchParams.get('conv') || searchParams.get('conversationId');
        if (targetId) {
          const found = data.find((c) => c.id === parseInt(targetId, 10));
          if (found) {
            setActiveConversation(found);
          } else {
            try {
              const single = await chatAPI.getConversation(targetId);
              setConversations((prev) => [single, ...prev.filter((c) => c.id !== single.id)]);
              setActiveConversation(single);
            } catch {
              // Ignore invalid conversation ID
            }
          }
        }
      } catch (err) {
        if (err?.code === 'legal_agreement_required') {
          await refreshUser();
          navigate('/accept-terms', { state: { from: '/chat' }, replace: true });
          return;
        }
        if (err?.code === 'student_verification_required') {
          await refreshUser();
          navigate('/verify-student?next=/chat', { replace: true });
          return;
        }
        console.error('Failed to load conversations:', err);
        setErrorConversations(err.detail || err.error || 'Failed to load conversations.');
      } finally {
        setLoadingConversations(false);
      }
    },
    [searchParams, refreshUser, navigate]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      loadConversations();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConversations]);

  // 2. Load messages when active conversation changes
  const activeConvId = activeConversation?.id ?? null;

  useEffect(() => {
    if (!activeConvId) {
      return undefined;
    }

    let isMounted = true;

    const fetchHistory = async () => {
      try {
        setLoadingMessages(true);
        setMessagesError(null);
        const data = await chatAPI.getMessages(activeConvId);
        if (isMounted) {
          const list = data.results || (Array.isArray(data) ? data : []);
          setMessages(list);
          setConversations((prev) =>
            prev.map((c) => (c.id === activeConvId ? { ...c, unread_count: 0 } : c))
          );
          window.dispatchEvent(new CustomEvent('cu-marketplace:chat-activity'));
        }
      } catch (err) {
        if (isMounted) {
          console.error('Failed to load messages:', err);
          setMessagesError(err.detail || err.error || 'Failed to load message history.');
        }
      } finally {
        if (isMounted) setLoadingMessages(false);
      }
    };

    fetchHistory();

    return () => {
      isMounted = false;
    };
  }, [activeConvId]);

  useEffect(() => {
    activeOtherUserIdRef.current = activeConversation?.other_user?.id ?? null;
  }, [activeConversation?.other_user?.id]);

  // 3. Manage WebSocket lifecycle for active conversation
  useEffect(() => {
    if (!activeConvId) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return undefined;
    }

    let isCancelled = false;

    const connectWebSocket = async () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setWsStatus(reconnectAttemptsRef.current === 0 ? 'connecting' : 'reconnecting');

      try {
        const ticketRes = await chatAPI.getWsTicket();
        if (isCancelled) return;

        const wsUrl = chatAPI.getWsUrl(activeConvId, ticketRes.ticket);
        const socket = new WebSocket(wsUrl);
        wsRef.current = socket;

        socket.onopen = () => {
          if (isCancelled) {
            socket.close();
            return;
          }
          setWsStatus('connected');
          reconnectAttemptsRef.current = 0;
          socket.send(JSON.stringify({ type: 'presence_subscribe' }));
          if (presenceIntervalRef.current) clearInterval(presenceIntervalRef.current);
          presenceIntervalRef.current = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              socket.send(JSON.stringify({ type: 'presence_ping' }));
            }
          }, 25000);
        };

        socket.onmessage = (event) => {
          if (isCancelled) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'presence_snapshot' && Array.isArray(data.online_user_ids)) {
              const onlineSet = new Set(data.online_user_ids.map(Number));
              const otherId = activeOtherUserIdRef.current;
              setPresenceMap((prev) => {
                const next = { ...prev };
                if (otherId != null) {
                  next[otherId] = onlineSet.has(Number(otherId));
                }
                onlineSet.forEach((uid) => {
                  next[uid] = true;
                });
                return next;
              });
            } else if (data.type === 'presence' && data.user_id != null) {
              setPresenceMap((prev) => ({
                ...prev,
                [Number(data.user_id)]: Boolean(data.is_online),
              }));
            } else if (data.type === 'chat_message' && data.message) {
              const newMsg = data.message;

              setMessages((prev) => {
                if (prev.some((m) => m.id === newMsg.id)) return prev;
                return [...prev, newMsg];
              });

              setConversations((prev) =>
                prev.map((c) => {
                  if (c.id === newMsg.conversation_id) {
                    return {
                      ...c,
                      latest_message: newMsg,
                      updated_at: newMsg.created_at,
                    };
                  }
                  return c;
                })
              );
              window.dispatchEvent(new CustomEvent('cu-marketplace:chat-activity'));
            } else if (data.type === 'error') {
              console.warn('WebSocket message error:', data.error);
              if (data.code === 'legal_agreement_required') {
                refreshUser().then(() => {
                  navigate('/accept-terms', { state: { from: '/chat' }, replace: true });
                });
              } else if (data.code === 'student_verification_required') {
                refreshUser().then(() => {
                  navigate('/verify-student?next=/chat', { replace: true });
                });
              }
            }
          } catch (e) {
            console.error('Failed to parse WebSocket message:', e);
          }
        };

        socket.onerror = (err) => {
          console.warn('WebSocket error:', err);
        };

        socket.onclose = (event) => {
          if (presenceIntervalRef.current) {
            clearInterval(presenceIntervalRef.current);
            presenceIntervalRef.current = null;
          }
          if (isCancelled) return;
          setWsStatus('disconnected');

          if (event.code === 4003) {
            refreshUser().then((fresh) => {
              if (fresh?.agreement_status?.requires_acceptance) {
                navigate('/accept-terms', { state: { from: '/chat' }, replace: true });
              } else if (fresh && !fresh.is_student_verified) {
                navigate('/verify-student?next=/chat', { replace: true });
              }
            });
            return;
          }

          if (event.code !== 1000 && event.code !== 4001) {
            const attempts = reconnectAttemptsRef.current;
            const delay = Math.min(1000 * Math.pow(2, attempts), 10000);
            reconnectAttemptsRef.current += 1;
            setWsStatus('reconnecting');
            reconnectTimeoutRef.current = setTimeout(() => {
              if (!isCancelled) connectWebSocket();
            }, delay);
          }
        };
      } catch (err) {
        if (isCancelled) return;
        if (err?.code === 'legal_agreement_required') {
          await refreshUser();
          navigate('/accept-terms', { state: { from: '/chat' }, replace: true });
          return;
        }
        if (err?.code === 'student_verification_required') {
          await refreshUser();
          navigate('/verify-student?next=/chat', { replace: true });
          return;
        }
        console.error('Failed to obtain WebSocket ticket:', err);
        setWsStatus('disconnected');
      }
    };

    connectWebSocket();

    return () => {
      isCancelled = true;
      if (presenceIntervalRef.current) {
        clearInterval(presenceIntervalRef.current);
        presenceIntervalRef.current = null;
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close(1000, 'Conversation switched or unmounted');
        wsRef.current = null;
      }
      setWsStatus('disconnected');
    };
  }, [activeConvId, refreshUser, navigate]);

  const handleSendMessage = (e) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || isSending || !activeConversation) return;

    const content = inputText.trim();
    setInputText('');

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      try {
        setIsSending(true);
        wsRef.current.send(JSON.stringify({ content }));
      } catch (err) {
        console.error('Failed to send message via WebSocket:', err);
        setMessagesError('Failed to send message. Please check your connection.');
      } finally {
        setIsSending(false);
      }
    } else {
      setMessagesError('Chat connection lost. Reconnecting...');
    }
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const handleSelectConversation = (conv) => {
    setActiveConversation(conv);
    setSearchParams({ conv: conv.id });
  };

  const handleBackToInbox = () => {
    setActiveConversation(null);
    setMessages([]);
    setWsStatus('disconnected');
    setSearchParams({});
  };

  const handleCloseNewChatModal = () => {
    setShowNewChatModal(false);
    setNewChatError(null);
  };

  const handleCreateNewChat = async (e) => {
    e.preventDefault();
    if (!newChatUserId) return;

    const targetId = parseInt(newChatUserId, 10);
    if (Number.isNaN(targetId)) {
      setNewChatError('Please enter a valid student user ID.');
      return;
    }
    if (user && targetId === user.id) {
      setNewChatError('You cannot start a conversation with yourself.');
      return;
    }

    try {
      setNewChatLoading(true);
      setNewChatError(null);
      const conv = await chatAPI.createOrGetConversation({
        other_user_id: targetId,
      });
      setShowNewChatModal(false);
      setNewChatUserId('');
      setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      setActiveConversation(conv);
      setSearchParams({ conv: conv.id });
    } catch (err) {
      console.error('Failed to create conversation:', err);
      setNewChatError(err.error || err.detail || 'User not found or unable to start chat.');
    } finally {
      setNewChatLoading(false);
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      const now = new Date();
      const isToday = date.toDateString() === now.toDateString();

      const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (isToday) return timeStr;

      return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${timeStr}`;
    } catch {
      return '';
    }
  };

  const filteredConversations = conversations.filter((c) => {
    if (!searchFilter.trim()) return true;
    const q = searchFilter.toLowerCase();
    const otherName = c.other_user?.username?.toLowerCase() || '';
    const title = (c.listing_title || c.request_title || '').toLowerCase();
    return otherName.includes(q) || title.includes(q);
  });

  return (
    <div className="container chat-container">
      <Link to="/" className="chat-home-link">
        <ArrowLeft size={15} strokeWidth={1.75} aria-hidden="true" />
        <span>Home</span>
      </Link>

      <div className="chat-shell">
        {/* LEFT INBOX */}
        <aside
          className={`chat-sidebar ${activeConversation ? 'mobile-hidden' : ''}`}
          aria-label="Conversations inbox"
        >
          <div className="chat-sidebar-header">
            <h1 className="chat-sidebar-title">Messages</h1>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowNewChatModal(true)}
              title="Start a new chat with student ID"
            >
              <Plus size={15} aria-hidden="true" />
              <span>New Chat</span>
            </Button>
          </div>

          <div className="chat-search-box">
            <Search size={15} className="chat-search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search conversations"
              placeholder="Search people or items..."
              className="chat-search-input"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
            />
          </div>

          {loadingConversations ? (
            <div className="chat-sidebar-skeletons" aria-busy="true" aria-label="Loading conversations">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="chat-thread-skeleton">
                  <div className="skeleton" style={{ width: '40px', height: '40px', borderRadius: '9999px' }} />
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div className="skeleton" style={{ height: '14px', width: '55%' }} />
                    <div className="skeleton" style={{ height: '12px', width: '85%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : errorConversations ? (
            <div className="chat-placeholder-state" role="alert">
              <div className="chat-placeholder-icon error">
                <AlertCircle size={24} aria-hidden="true" />
              </div>
              <p className="chat-placeholder-title">Unable to load inbox</p>
              <p className="chat-placeholder-desc">{errorConversations}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => loadConversations()}
                style={{ marginTop: 'var(--space-4)' }}
              >
                <RefreshCw size={14} aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="chat-placeholder-state">
              <div className="chat-placeholder-icon">
                <MessageSquare size={24} aria-hidden="true" />
              </div>
              <p className="chat-placeholder-title">No conversations yet</p>
              <p className="chat-placeholder-desc">
                Contact a seller on a listing or a student on Campus Requests to start chatting.
              </p>
            </div>
          ) : (
            <ul className="chat-thread-list">
              {filteredConversations.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                const otherUser = conv.other_user?.username || 'Student';
                const otherUserId = conv.other_user?.id;
                const isOtherOnline = Boolean(
                  otherUserId != null
                    ? (presenceMap[otherUserId] ?? conv.other_user?.is_online)
                    : false
                );
                const initial = otherUser.charAt(0).toUpperCase();
                const latestMsg = conv.latest_message;

                return (
                  <li key={conv.id} className="chat-thread-li">
                    <button
                      type="button"
                      className={`chat-thread-item ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectConversation(conv)}
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <div className="chat-avatar-wrap">
                        <div className="chat-avatar" aria-hidden="true">
                          {initial}
                        </div>
                        <span
                          className={`chat-presence-dot ${isOtherOnline ? 'online' : 'offline'}`}
                          title={isOtherOnline ? 'Online' : 'Offline'}
                          aria-label={isOtherOnline ? 'Online' : 'Offline'}
                        />
                      </div>
                      <div className="chat-thread-content">
                        <div className="chat-thread-top">
                          <span className="chat-thread-username">{otherUser}</span>
                          {latestMsg?.created_at && (
                            <span className="chat-thread-time">{formatTime(latestMsg.created_at)}</span>
                          )}
                        </div>

                        {(conv.listing_title || conv.request_title) && (
                          <div
                            className="chat-thread-context"
                            title={conv.listing_title || conv.request_title}
                          >
                            <Tag size={11} aria-hidden="true" />
                            <span>
                              {conv.request_id ? `Request: ${conv.request_title}` : conv.listing_title}
                            </span>
                          </div>
                        )}

                        <div className="chat-thread-preview-row">
                          <span className="chat-thread-preview">
                            {latestMsg ? (
                              <>
                                {latestMsg.sender_id === user?.id ? 'You: ' : ''}
                                {latestMsg.content}
                              </>
                            ) : (
                              <em>No messages yet</em>
                            )}
                          </span>
                          {conv.unread_count > 0 && (
                            <span className="chat-unread-badge" aria-label={`${conv.unread_count} unread`}>
                              {conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        {/* RIGHT ACTIVE CONVERSATION */}
        <section
          className={`chat-main ${!activeConversation ? 'mobile-hidden' : ''}`}
          aria-label="Active conversation"
        >
          {activeConversation ? (
            <>
              <header className="chat-main-header">
                <div className="chat-main-header-left">
                  <button
                    type="button"
                    className="icon-btn chat-back-btn"
                    onClick={handleBackToInbox}
                    aria-label="Back to inbox"
                  >
                    <ArrowLeft size={20} aria-hidden="true" />
                  </button>

                  <div className="chat-avatar chat-avatar-sm" aria-hidden="true">
                    {(activeConversation.other_user?.username || 'S').charAt(0).toUpperCase()}
                  </div>

                  <div className="chat-header-user-info">
                    <span className="chat-header-username">
                      {activeConversation.other_user?.username || 'Student'}
                    </span>
                    {(() => {
                      const otherId = activeConversation.other_user?.id;
                      const isOtherOnline = Boolean(
                        otherId != null
                          ? (presenceMap[otherId] ?? activeConversation.other_user?.is_online)
                          : false
                      );
                      const dotClass =
                        wsStatus === 'connected'
                          ? (isOtherOnline ? 'online' : 'offline')
                          : wsStatus;
                      return (
                        <span className="chat-header-status" aria-live="polite">
                          <span className={`status-dot ${dotClass}`} aria-hidden="true" />
                          {wsStatus === 'connected' && (isOtherOnline ? 'Online' : 'Offline')}
                          {wsStatus === 'connecting' && 'Connecting...'}
                          {wsStatus === 'reconnecting' && 'Reconnecting...'}
                          {wsStatus === 'disconnected' && 'Offline'}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {(activeConversation.listing_title || activeConversation.request_title) && (
                  <div
                    className="chat-header-context-chip"
                    title={activeConversation.listing_title || activeConversation.request_title}
                  >
                    {activeConversation.listing_image && !brokenThumbUrls[activeConversation.listing_image] ? (
                      <img
                        src={activeConversation.listing_image}
                        alt=""
                        className="chat-header-listing-thumb"
                        onError={() =>
                          setBrokenThumbUrls((prev) => ({
                            ...prev,
                            [activeConversation.listing_image]: true,
                          }))
                        }
                      />
                    ) : (
                      <Tag size={13} aria-hidden="true" />
                    )}
                    <span className="chat-header-context-text">
                      {activeConversation.request_id
                        ? `Request: ${activeConversation.request_title}`
                        : activeConversation.listing_title}
                    </span>
                  </div>
                )}
              </header>

              <div className="chat-messages-container">
                {loadingMessages ? (
                  <div className="chat-placeholder-state" aria-busy="true">
                    <RefreshCw size={22} className="chat-spin-icon" aria-hidden="true" />
                    <p className="chat-placeholder-desc" style={{ marginTop: 'var(--space-3)' }}>
                      Loading message history...
                    </p>
                  </div>
                ) : messagesError ? (
                  <div className="chat-placeholder-state" role="alert">
                    <div className="chat-placeholder-icon error">
                      <AlertCircle size={24} aria-hidden="true" />
                    </div>
                    <p className="chat-placeholder-title">Message error</p>
                    <p className="chat-placeholder-desc">{messagesError}</p>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="chat-placeholder-state">
                    <div className="chat-placeholder-icon">
                      <MessageSquare size={24} aria-hidden="true" />
                    </div>
                    <p className="chat-placeholder-title">Start the conversation</p>
                    <p className="chat-placeholder-desc">
                      Say hello to {activeConversation.other_user?.username || 'the student'} below.
                    </p>
                  </div>
                ) : (
                  messages.map((msg, index) => {
                    const isMe = msg.sender_id === user?.id;
                    const showDateSeparator =
                      index === 0 ||
                      new Date(messages[index - 1].created_at).toDateString() !==
                        new Date(msg.created_at).toDateString();

                    return (
                      <React.Fragment key={msg.id || index}>
                        {showDateSeparator && (
                          <div className="chat-date-separator">
                            <span>
                              {new Date(msg.created_at).toLocaleDateString([], { dateStyle: 'medium' })}
                            </span>
                          </div>
                        )}
                        <div className={`message-row ${isMe ? 'sent' : 'received'}`}>
                          <div className="message-bubble">{msg.content}</div>
                          <div className="message-meta">
                            <span>{formatTime(msg.created_at)}</span>
                            {isMe && (
                              <span
                                className="message-read-icon"
                                title={msg.is_read ? 'Read' : 'Delivered'}
                                aria-label={msg.is_read ? 'Read' : 'Delivered'}
                              >
                                {msg.is_read ? (
                                  <CheckCheck size={13} className="read-check-active" aria-hidden="true" />
                                ) : (
                                  <Check size={13} aria-hidden="true" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="chat-input-container">
                <form className="chat-input-form" onSubmit={handleSendMessage}>
                  <label htmlFor="chat-composer" className="visually-hidden">
                    Message input
                  </label>
                  <textarea
                    id="chat-composer"
                    className="chat-textarea"
                    placeholder="Write a message... (Enter to send, Shift+Enter for newline)"
                    value={inputText}
                    rows={1}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={isSending}
                  />
                  <button
                    type="submit"
                    className="chat-send-btn"
                    disabled={!inputText.trim() || isSending}
                    aria-label="Send message"
                    title="Send message"
                  >
                    <SendHorizontal size={17} aria-hidden="true" />
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="chat-placeholder-state">
              <div className="chat-placeholder-icon">
                <MessageSquare size={26} aria-hidden="true" />
              </div>
              <h2 className="chat-placeholder-title">Select a conversation</h2>
              <p className="chat-placeholder-desc">
                Choose a conversation from your inbox or start a new chat using a student ID.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* NEW CHAT NATIVE DIALOG */}
      <dialog
        ref={newChatDialogRef}
        className="app-dialog"
        aria-labelledby="new-chat-dialog-title"
        onCancel={(e) => {
          e.preventDefault();
          handleCloseNewChatModal();
        }}
      >
        <div className="app-dialog-inner">
          <div className="app-dialog-header">
            <h2 id="new-chat-dialog-title" className="app-dialog-title">
              Start a New Conversation
            </h2>
            <button
              type="button"
              className="icon-btn"
              onClick={handleCloseNewChatModal}
              aria-label="Close modal"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleCreateNewChat} className="chat-modal-form">
            <p className="chat-modal-desc">
              Enter a student&apos;s user ID to begin a private one-to-one conversation.
            </p>

            <div className="field-group">
              <label htmlFor="new-chat-user-id" className="field-label">
                Student User ID
              </label>
              <input
                id="new-chat-user-id"
                type="number"
                required
                placeholder="e.g. 2"
                className="field-control"
                value={newChatUserId}
                onChange={(e) => setNewChatUserId(e.target.value)}
                autoFocus
              />
            </div>

            {newChatError && (
              <div className="alert alert-error" role="alert">
                <AlertCircle size={15} aria-hidden="true" />
                <span>{newChatError}</span>
              </div>
            )}

            <div className="chat-modal-actions">
              <Button type="button" variant="outline" onClick={handleCloseNewChatModal}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={newChatLoading}>
                {newChatLoading ? 'Starting...' : 'Start Chat'}
              </Button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
}
