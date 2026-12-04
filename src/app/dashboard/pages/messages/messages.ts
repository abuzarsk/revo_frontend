import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  PLATFORM_ID,
  ViewChild,
  inject,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  STORAGE_KEYS,
} from '../../../../constants';
import { Apiservice } from '../../../../services/apiservice';

interface ChatMessage {
  id: string;
  from: 'me' | 'them';
  text: string;
  at: string;
}

interface Thread {
  id: string;
  name: string;
  subtitle: string;
  avatar: string;
  unread: number;
  userId: number;
  partyType: 'company' | 'mediator';
  partyId: number;
  last?: ChatMessage;
  messages: ChatMessage[];
}

@Component({
  selector: 'app-messages',
  imports: [CommonModule, FormsModule],
  templateUrl: './messages.html',
  styleUrl: './messages.css',
})
export class Messages implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);

  query = '';
  draft = '';
  activeThreadId: string | null = null;
  threads: Thread[] = [];
  threadsLoading = false;
  threadsError = '';
  sendError = '';
  sending = false;

  @ViewChild('chat') chat?: ElementRef<HTMLElement>;

  private token: string | null = null;
  private viewerRole: number | null = null;
  private pollTimer?: ReturnType<typeof setInterval>;
  private refreshing = false;

  constructor(
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token || null;
    const stored = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
    this.viewerRole = stored != null && stored !== '' ? Number(stored) : null;
    this.refresh(true);
    this.pollTimer = setInterval(() => this.refresh(false), 15000);
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  get isMember(): boolean {
    return this.viewerRole === ENTITY_TYPE_IDS.USER;
  }

  get visibleThreads(): Thread[] {
    const query = this.query.trim().toLowerCase();
    return this.threads.filter((thread) => !query || thread.name.toLowerCase().includes(query));
  }

  get activeThread(): Thread | null {
    return this.threads.find((thread) => thread.id === this.activeThreadId) ?? null;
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

  lastMessage(thread: Thread): ChatMessage | undefined {
    return thread.messages[thread.messages.length - 1] ?? thread.last;
  }

  threadAgo(thread: Thread): string {
    const last = this.lastMessage(thread);
    return last ? this.ago(last.at) : '';
  }

  openThread(id: string): void {
    this.activeThreadId = id;
    this.sendError = '';
    this.threads = this.threads.map((thread) => (thread.id === id ? { ...thread, unread: 0 } : thread));
    this.loadActiveThread(true);
  }

  send(): void {
    const text = this.draft.trim().slice(0, 1000);
    const active = this.activeThread;
    if (!active || !text || this.sending || !this.token) {
      return;
    }
    this.sending = true;
    this.sendError = '';
    const payload = this.isMember
      ? { party_type: active.partyType, party_id: active.partyId, body: text }
      : { user_id: active.userId, body: text };
    this.api.sendMessage(this.token, payload).subscribe({
      next: (res: any) => {
        const message = this.toMessage(res?.data);
        this.threads = this.threads.map((thread) => {
          if (thread.id !== active.id) {
            return thread;
          }
          const messages = message
            ? thread.messages.some((item) => item.id === message.id)
              ? thread.messages
              : [...thread.messages, message]
            : thread.messages;
          return {
            ...thread,
            last: message ?? thread.last,
            messages,
          };
        });
        this.draft = '';
        this.sending = false;
        this.cdr.markForCheck();
        this.scrollChat();
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        this.sendError = error?.error?.message || error?.message || 'Could not send this message.';
        this.sending = false;
        this.cdr.markForCheck();
      },
    });
  }

  onDraftKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.send();
    }
  }

  private refresh(initial: boolean): void {
    if (!this.token || this.refreshing) {
      if (initial && !this.token) {
        this.threadsLoading = false;
        this.threadsError = 'Please log in to view messages.';
        this.cdr.markForCheck();
      }
      return;
    }
    this.refreshing = true;
    if (initial) {
      this.threadsLoading = true;
      this.threadsError = '';
    }
    this.api.getMessages(this.token).subscribe({
      next: (res: any) => {
        this.applyThreads(Array.isArray(res?.data) ? res.data : []);
        this.threadsLoading = false;
        this.threadsError = '';
        const active = this.activeThread;
        if (!active) {
          this.refreshing = false;
          this.cdr.markForCheck();
          return;
        }
        this.api
          .getMessageThread(
            this.token!,
            { user_id: active.userId, party_type: active.partyType, party_id: active.partyId },
            this.isMember,
          )
          .subscribe({
            next: (threadRes: any) => {
              this.replaceMessages(active.id, threadRes?.data?.messages);
              this.refreshing = false;
              this.cdr.markForCheck();
            },
            error: () => {
              this.refreshing = false;
              this.cdr.markForCheck();
            },
          });
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        if (initial) {
          this.threads = [];
          this.threadsError = error?.error?.message || error?.message || 'Failed to load messages.';
        }
        this.threadsLoading = false;
        this.refreshing = false;
        this.cdr.markForCheck();
      },
    });
  }

  private loadActiveThread(scroll: boolean): void {
    const active = this.activeThread;
    if (!active || !this.token) {
      return;
    }
    this.api
      .getMessageThread(
        this.token,
        { user_id: active.userId, party_type: active.partyType, party_id: active.partyId },
        this.isMember,
      )
      .subscribe({
        next: (res: any) => {
          this.replaceMessages(active.id, res?.data?.messages);
          this.cdr.markForCheck();
          if (scroll) {
            this.scrollChat();
          }
        },
        error: (error: { error?: { message?: string }; message?: string }) => {
          this.sendError = error?.error?.message || error?.message || 'Could not open this conversation.';
          this.cdr.markForCheck();
        },
      });
  }

  private applyThreads(rows: Record<string, unknown>[]): void {
    const previous = new Map(this.threads.map((thread) => [thread.id, thread]));
    this.threads = rows.map((row) => {
      const id = String(row['id'] ?? '');
      const existing = previous.get(id);
      const last = this.toMessage(row['last']);
      return {
        id,
        name: String(row['name'] || 'Conversation'),
        subtitle: String(row['subtitle'] || ''),
        avatar: this.initials(String(row['name'] || '')),
        unread: Number(row['unread'] || 0),
        userId: Number(row['user_id'] || 0),
        partyType: row['party_type'] === 'mediator' ? 'mediator' : 'company',
        partyId: Number(row['party_id'] || 0),
        last: last ?? undefined,
        messages: existing?.messages ?? [],
      };
    });
  }

  private replaceMessages(threadId: string, rows: unknown): void {
    const messages = Array.isArray(rows)
      ? rows.map((row) => this.toMessage(row)).filter((row): row is ChatMessage => !!row)
      : [];
    this.threads = this.threads.map((thread) =>
      thread.id === threadId
        ? { ...thread, unread: 0, messages, last: messages[messages.length - 1] ?? thread.last }
        : thread,
    );
  }

  private toMessage(value: unknown): ChatMessage | null {
    if (!value || typeof value !== 'object') {
      return null;
    }
    const row = value as { id?: unknown; from?: unknown; text?: unknown; at?: unknown };
    if (row.id == null || row.text == null) {
      return null;
    }
    return {
      id: String(row.id),
      from: row.from === 'me' ? 'me' : 'them',
      text: String(row.text),
      at: String(row.at || new Date().toISOString()),
    };
  }

  private initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    const letters = parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : name.slice(0, 2);
    return letters.toUpperCase() || '•';
  }

  private scrollChat(): void {
    setTimeout(() => {
      const element = this.chat?.nativeElement;
      if (element) {
        element.scrollTop = element.scrollHeight;
      }
    });
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }
}
