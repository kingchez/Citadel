"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Bell, AlertTriangle, Info, AlertCircle, ExternalLink, CheckCircle2 } from "lucide-react";
import { cn, formatTimeAgo } from "@/lib/utils";
import type { CitadelNotification } from "@/lib/notifications";
import { safeLink } from "@/lib/workspace-types";
import { loadReadIds, markNotificationRead, NOTIF_SYNC_EVENT } from "@/lib/notif-read";

function NotificationItem({
  notification,
  read,
  resolving,
  onOpen,
  onResolve,
}: {
  notification: CitadelNotification;
  read: boolean;
  resolving: boolean;
  onOpen: (id: string) => void;
  onResolve: (n: CitadelNotification) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const getIcon = () => {
    switch (notification.type) {
      case "error":
        return <AlertTriangle className="w-5 h-5 text-[var(--color-red)]" />;
      case "warning":
        return <AlertCircle className="w-5 h-5 text-[var(--color-amber)]" />;
      default:
        return <Info className="w-5 h-5 text-[var(--color-cyan)]" />;
    }
  };

  const resolvedLink =
    safeLink(notification.link_url) ??
    (notification.video_id ? { href: `/pipeline/videos/${notification.video_id}`, external: false } : null);
  const subtitle = notification.video_title || notification.source_label || "Workspace Alert";

  const handleClick = () => {
    if (!read) onOpen(notification.id);
    setExpanded((e) => !e);
  };

  return (
    <div
      className={cn(
        "relative block p-4 rounded-xl cursor-pointer transition-colors",
        !read ? "bg-[var(--color-purple-soft)]/60 border-l-3 border-[var(--color-purple)]" : "bg-transparent hover:bg-[var(--surface-raised)]"
      )}
      onClick={handleClick}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      <div className="flex gap-3">
        <div className="flex-shrink-0 mt-0.5">{getIcon()}</div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4 className={cn("font-medium text-sm truncate", !read && "text-[var(--text)]")}>{notification.title}</h4>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              {notification.occurrences && notification.occurrences > 1 && (
                <span className="text-[10px] font-semibold text-[var(--color-amber)]">×{notification.occurrences}</span>
              )}
              <span className="text-[10px] text-[var(--text-faint)]">{formatTimeAgo(notification.created_at)}</span>
            </div>
          </div>
          <p className="mt-1 text-sm text-[var(--text-muted)] truncate">{notification.summary}</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--text-faint)] font-mono truncate">{subtitle}</p>
            {notification.workspace_alert_id && (
              <button
                type="button"
                disabled={resolving}
                onClick={(e) => {
                  e.stopPropagation();
                  onResolve(notification);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--color-green)] hover:opacity-80 disabled:opacity-50 flex-shrink-0"
              >
                <CheckCircle2 className="w-3 h-3" />
                <span>{resolving ? "Resolving..." : "Resolve"}</span>
              </button>
            )}
          </div>

          {expanded && (notification.detail || resolvedLink) && (
            <div className="mt-3 p-3 rounded-lg bg-[var(--bg)] border border-[var(--border)] animate-fade-in space-y-2">
              {notification.detail && (
                <p className="text-sm text-[var(--text-muted)] whitespace-pre-wrap">{notification.detail}</p>
              )}
              {resolvedLink && (
                <a
                  href={resolvedLink.href}
                  target={resolvedLink.external ? "_blank" : undefined}
                  rel={resolvedLink.external ? "noopener noreferrer" : undefined}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-purple)] hover:opacity-80"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open details</span>
                </a>
              )}
            </div>
          )}
        </div>
        {!read && <div className="w-2 h-2 rounded-full bg-[var(--color-purple)] flex-shrink-0 mt-1" />}
      </div>
    </div>
  );
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<CitadelNotification[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadIds());
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(() => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((data: { notifications?: CitadelNotification[] }) => {
        setNotifications(data.notifications || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 60_000);
    const handleSync = () => {
      setReadIds(loadReadIds());
      loadNotifications();
    };
    window.addEventListener(NOTIF_SYNC_EVENT, handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      clearInterval(interval);
      window.removeEventListener(NOTIF_SYNC_EVENT, handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [loadNotifications]);

  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;

  const handleMarkRead = (id: string) => setReadIds(markNotificationRead(id));
  const handleMarkAllRead = () => setReadIds(markNotificationRead(notifications.map((n) => n.id)));

  const handleResolve = async (n: CitadelNotification) => {
    if (!n.workspace_alert_id) return;
    setResolvingId(n.id);
    try {
      const res = await fetch(`/api/workspace/notifications/${n.workspace_alert_id}/resolve`, { method: "POST" });
      if (res.ok) {
        setReadIds(markNotificationRead([n.id, `ws:${n.workspace_alert_id}`]));
        setNotifications((prev) => prev.filter((item) => item.id !== n.id));
      }
    } finally {
      setResolvingId(null);
    }
  };

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
          setOpen(false);
        }
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative">
      <button
        ref={bellRef}
        onClick={() => setOpen(!open)}
        className="relative p-2 rounded-xl btn-ghost"
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
      >
        <Bell className="w-5 h-5 text-[var(--text-muted)]" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[var(--color-red)] text-[10px] font-bold text-white flex items-center justify-center animate-pulse">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={dropdownRef}
          className="notif-dropdown fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-[var(--surface)] border border-[var(--border)] rounded-2xl shadow-2xl overflow-hidden z-50"
          role="menu"
        >
          <div className="flex items-center justify-between p-4 border-b border-[var(--border)]">
            <h3 className="font-semibold text-[var(--text)]">Notifications</h3>
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="text-sm text-[var(--color-purple)] hover:opacity-80 font-medium">
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-[400px] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-8 text-center text-[var(--text-faint)]">
                <Bell className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>No notifications yet</p>
              </div>
            ) : (
              notifications.map((n) => (
                <NotificationItem
                  key={n.id}
                  notification={n}
                  read={readIds.has(n.id)}
                  resolving={resolvingId === n.id}
                  onOpen={handleMarkRead}
                  onResolve={handleResolve}
                />
              ))
            )}
          </div>

          <div className="p-3 border-t border-[var(--border)]">
            <a
              href="/notifications"
              className="block w-full text-center text-sm text-[var(--color-purple)] hover:opacity-80 font-medium py-2"
              onClick={() => setOpen(false)}
            >
              View all notifications →
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
