import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Apiservice } from '../../../../services/apiservice';
import { ENTITY_TYPE_IDS, getTokenFromLocalStorage, ROUTES, STORAGE_KEYS } from '../../../../constants';
import { readRoleId } from '../member/member-role';

interface ConnectedUser {
  revo_user_id?: number;
  revo_user_name?: string;
  revo_user_email?: string;
  revo_user_phone?: string;
  connect_id?: number;
  connect_status?: number;
  created_on?: string;
  updated_on?: string;
  note?: string;
}

type UserFilter = 'connected' | 'blocked';

@Component({
  selector: 'app-connected-users',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './connected-users.html',
  styleUrl: './connected-users.css',
})
export class ConnectedUsers implements OnInit {
  readonly connectedUsersRoute = '/' + ROUTES.CONNECTED_USERS;
  users: ConnectedUser[] = [];
  query = '';
  loading = false;
  error = '';
  actionBusyId: number | null = null;
  filter: UserFilter = 'connected';
  roleId = readRoleId();

  private token: string | null = null;

  constructor(
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token ?? null;
  }

  ngOnInit(): void {
    this.load();
  }

  get roleLabel(): string {
    return this.roleId === ENTITY_TYPE_IDS.MEDIATOR ? 'mediator' : 'company';
  }

  get isBlockedView(): boolean {
    return this.filter === 'blocked';
  }

  get visibleUsers(): ConnectedUser[] {
    const query = this.query.trim().toLowerCase();
    if (!query) {
      return this.users;
    }
    return this.users.filter((user) => {
      const haystack = [user.revo_user_name, user.revo_user_email, user.revo_user_phone]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  setFilter(filter: UserFilter): void {
    if (this.filter === filter) {
      return;
    }
    this.filter = filter;
    this.query = '';
    this.load();
  }

  initials(user: ConnectedUser): string {
    const name = String(user.revo_user_name || '').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return (name.slice(0, 2) || 'U').toUpperCase();
  }

  blockUser(user: ConnectedUser): void {
    const userId = Number(user.revo_user_id || 0);
    if (!userId || !this.token || this.actionBusyId != null) {
      return;
    }
    if (!confirm(`Block ${user.revo_user_name || 'this user'}? They will lose access to your products.`)) {
      return;
    }
    this.updateUserStatus(userId, 3, 'Blocked by ' + this.roleLabel);
  }

  unblockUser(user: ConnectedUser): void {
    const userId = Number(user.revo_user_id || 0);
    if (!userId || !this.token || this.actionBusyId != null) {
      return;
    }
    this.updateUserStatus(userId, 1, 'Unblocked by ' + this.roleLabel);
  }

  userDetailLink(user: ConnectedUser): string[] | null {
    const id = Number(user.revo_user_id || 0);
    if (!Number.isFinite(id) || id <= 0) {
      return null;
    }
    return [this.connectedUsersRoute, String(id)];
  }

  private updateUserStatus(userId: number, status: number, note: string): void {
    if (!this.token) {
      return;
    }
    this.actionBusyId = userId;
    this.error = '';
    const request =
      this.roleId === ENTITY_TYPE_IDS.MEDIATOR
        ? this.api.mediatorBlockUser(this.token, { user_id: userId, status, note })
        : this.api.companyBlockUser(this.token, { user_id: userId, status, note });

    request.subscribe({
      next: () => {
        this.actionBusyId = null;
        this.load();
      },
      error: (err: { error?: { message?: string } }) => {
        this.actionBusyId = null;
        this.error = err?.error?.message || 'Could not update user.';
        this.cdr.markForCheck();
      },
    });
  }

  private load(): void {
    if (!this.token) {
      this.error = 'Sign in to view connected users.';
      return;
    }

    const isMediator = this.roleId === ENTITY_TYPE_IDS.MEDIATOR;
    const request = this.isBlockedView
      ? isMediator
        ? this.api.getMediatorBlockedUsers(this.token)
        : this.api.getCompanyBlockedUsers(this.token)
      : isMediator
        ? this.api.getMediatorConnectedUsers(this.token)
        : this.api.getCompanyConnectedUsers(this.token);

    this.loading = true;
    this.error = '';
    request.subscribe({
      next: (res: { data?: ConnectedUser[] }) => {
        this.users = Array.isArray(res?.data) ? res.data : [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.users = [];
        this.loading = false;
        this.error = err?.error?.message || 'Users could not be loaded.';
        this.cdr.markForCheck();
      },
    });
  }
}
