import { ChangeDetectorRef, Component, OnDestroy, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Router } from '@angular/router';
import { getTokenFromLocalStorage, STORAGE_KEYS } from '../../../../constants';
import { Apiservice } from '../../../../services/apiservice';

interface Notice {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  kind: 'payout' | 'submission' | 'message' | 'system';
  route: string;
}

@Component({
  selector: 'app-notifications',
  imports: [CommonModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.css',
})
export class Notifications implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);

  filter: 'all' | 'unread' = 'all';
  notices: Notice[] = [];
  noticesLoading = false;
  noticesError = '';
  token: string | null = null;

  private pollTimer?: ReturnType<typeof setInterval>;

  constructor(
    private router: Router,
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token || null;
    this.loadNotices(true);
    this.pollTimer = setInterval(() => this.loadNotices(false), 15000);
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  get unreadCount(): number {
    return this.notices.filter((item) => !item.read).length;
  }

  get visibleNotices(): Notice[] {
    return this.filter === 'unread' ? this.notices.filter((item) => !item.read) : this.notices;
  }

  ago(iso: string): string {
    const minutes = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) {
      return 'just now';
    }
    if (minutes < 60) {
      return `${Math.round(minutes)}m ago`;
    }
    if (minutes < 1440) {
      return `${Math.round(minutes / 60)}h ago`;
    }
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  openNotice(notice: Notice): void {
    this.notices = this.notices.map((item) => (item.id === notice.id ? { ...item, read: true } : item));
    if (this.token && !notice.read) {
      this.api.markNotificationRead(this.token, notice.id).subscribe({ error: () => undefined });
    }
    if (notice.route) {
      this.router.navigateByUrl(notice.route);
    }
  }

  markAllRead(): void {
    this.notices = this.notices.map((item) => ({ ...item, read: true }));
    if (!this.token) {
      return;
    }
    this.api.markNotificationRead(this.token).subscribe({
      error: () => this.loadNotices(false),
    });
  }

  clearNotices(): void {
    this.notices = [];
    if (!this.token) {
      return;
    }
    this.api.clearNotifications(this.token).subscribe({
      error: () => this.loadNotices(false),
    });
  }

  private loadNotices(initial: boolean): void {
    if (!this.token) {
      if (initial) {
        this.noticesLoading = false;
        this.noticesError = 'Please log in to view notifications.';
        this.cdr.markForCheck();
      }
      return;
    }
    if (initial) {
      this.noticesLoading = true;
      this.noticesError = '';
    }
    this.api.getNotifications(this.token).subscribe({
      next: (res: any) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        this.notices = rows
          .map((row: Record<string, unknown>) => this.toNotice(row))
          .filter((row: Notice | null): row is Notice => !!row);
        this.noticesLoading = false;
        this.noticesError = '';
        this.cdr.markForCheck();
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        if (initial) {
          this.notices = [];
          this.noticesError = error?.error?.message || error?.message || 'Failed to load notifications.';
        }
        this.noticesLoading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private toNotice(row: Record<string, unknown>): Notice | null {
    if (row['id'] == null) {
      return null;
    }
    const kind = String(row['kind'] || 'system');
    return {
      id: String(row['id']),
      title: String(row['title'] || 'Notification'),
      body: String(row['body'] || ''),
      at: String(row['at'] || new Date().toISOString()),
      read: !!row['read'],
      kind: kind === 'payout' || kind === 'submission' || kind === 'message' ? kind : 'system',
      route: String(row['route'] || ''),
    };
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }
}
