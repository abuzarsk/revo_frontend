import { Component, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Apiservice } from '../../../../services/apiservice';
import { getTokenFromLocalStorage, STORAGE_KEYS, USER_ROLES } from '../../../../constants';

@Component({
  selector: 'app-users',
  imports: [CommonModule, FormsModule],
  templateUrl: './users.html',
  styleUrl: './users.css',
})
export class Users {
  token: any;
  usersList: any[] = [];
  loading = false;
  error = '';
  search = '';
  page = 1;
  perPage = 20;
  total = 0;
  lastPage = 1;

  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private apiService: Apiservice, private cdr: ChangeDetectorRef) {
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token ?? null;
  }

  ngOnInit(): void {
    this.loadUsers(1);
  }

  get rangeFrom(): number {
    if (!this.total) return 0;
    return (this.page - 1) * this.perPage + 1;
  }

  get rangeTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  get filteredUsers(): any[] {
    const query = this.search.trim().toLowerCase();
    if (!query) {
      return this.usersList;
    }
    return this.usersList.filter((row) => {
      const haystack = [row?.revo_user_name, row?.revo_user_email, row?.revo_user_phone]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }

  onSearchChange(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.cdr.detectChanges(), 150);
  }

  submitSearch(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.cdr.detectChanges();
  }

  clearSearch(): void {
    if (!this.search) return;
    this.search = '';
    this.cdr.detectChanges();
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage || page === this.page || this.loading) return;
    this.loadUsers(page);
  }

  loadUsers(page: number): void {
    if (!this.token) return;
    this.loading = true;
    this.error = '';
    this.apiService.getUsers(this.token, page).subscribe({
      next: (res: any) => {
        const payload = res?.data ?? {};
        this.usersList = Array.isArray(payload.data)
          ? payload.data
          : Array.isArray(payload)
            ? payload
            : [];
        const pagination = payload.pagination ?? {};
        this.page = Number(pagination.page ?? page);
        this.perPage = Number(pagination.per_page ?? this.perPage);
        this.total = Number(pagination.total ?? this.usersList.length);
        this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load users.';
        this.cdr.detectChanges();
      },
    });
  }

  private readonly roleIdToLabel: Record<number, string> = {
    1: USER_ROLES.ADMIN,
    2: USER_ROLES.COMPANY,
    3: USER_ROLES.MEDIATOR,
    4: USER_ROLES.USER,
  };

  formatRoles(roles: number[] | null | undefined): string {
    if (!roles || !Array.isArray(roles)) return '—';
    const labels = roles.map((id) => this.roleIdToLabel[id] ?? id);
    return labels.length ? labels.join(', ') : '—';
  }

  formatRoleId(roleId: number | null | undefined): string {
    if (roleId == null) return '—';
    return this.roleIdToLabel[roleId] ?? String(roleId);
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }
}
