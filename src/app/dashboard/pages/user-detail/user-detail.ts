import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  IMAGE_FOLDERS,
  ROUTES,
  STORAGE_KEYS,
} from '../../../../constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId } from '../member/member-role';

interface UserProfile {
  revo_user_id?: number;
  revo_user_name?: string;
  revo_user_email?: string;
  revo_user_phone?: string;
}

interface UserSubmission {
  id: number;
  product_id?: number;
  product_name?: string;
  order_id?: string;
  product_price?: number | string;
  order_amount?: number | string;
  reviewer_name?: string;
  deal_type?: string;
  less?: number | string;
  status?: string;
  refund_submission_count?: number | string;
  refund_accept_status?: number | string;
  promoted_by?: string;
  promoter_type?: string;
  submission_channel?: string;
  created_on?: string;
  updated_on?: string;
  submission?: unknown;
  form_json?: unknown;
}

interface DetailField {
  id: string;
  label: string;
  value: string;
  image: boolean;
}

@Component({
  selector: 'app-user-detail',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './user-detail.html',
  styleUrl: './user-detail.css',
})
export class UserDetail implements OnInit {
  readonly connectedUsersRoute = '/' + ROUTES.CONNECTED_USERS;
  roleId = readRoleId();
  userId = '';
  user: UserProfile | null = null;
  connectStatus = 0;
  connectNote = '';
  rows: UserSubmission[] = [];
  products: { id: number | string; name: string }[] = [];
  productFilter = 'all';
  loading = true;
  error = '';
  page = 1;
  perPage = 50;
  total = 0;
  lastPage = 1;
  expandedId: number | null = null;

  private token: string | null = null;

  constructor(
    private api: Apiservice,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token ?? null;
  }

  ngOnInit(): void {
    if (this.roleId !== ENTITY_TYPE_IDS.COMPANY && this.roleId !== ENTITY_TYPE_IDS.MEDIATOR) {
      this.router.navigate(['/']);
      return;
    }
    this.route.paramMap.subscribe((params) => {
      this.userId = String(params.get('id') || '');
      if (!this.userId) {
        this.loading = false;
        this.error = 'User not found.';
        this.cdr.markForCheck();
        return;
      }
      this.load(1);
    });
  }

  get roleLabel(): string {
    return this.roleId === ENTITY_TYPE_IDS.MEDIATOR ? 'mediator' : 'company';
  }

  get showingFrom(): number {
    if (!this.total) {
      return 0;
    }
    return (this.page - 1) * this.perPage + 1;
  }

  get showingTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  initials(): string {
    const name = String(this.user?.revo_user_name || '').trim();
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return (name.slice(0, 2) || 'U').toUpperCase();
  }

  onProductChange(): void {
    this.load(1);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage || page === this.page || this.loading) {
      return;
    }
    this.load(page);
  }

  toggleExpanded(row: UserSubmission): void {
    this.expandedId = this.expandedId === row.id ? null : row.id;
  }

  channelLabel(row: UserSubmission): string {
    return row.submission_channel || (row.promoter_type === 'Mediator' ? 'Via Mediator' : 'Direct');
  }

  submissionStatusKey(_row: UserSubmission): string {
    return 'submitted';
  }

  submissionStatusLabel(_row: UserSubmission): string {
    return 'Submitted';
  }

  refundStatusKey(row: UserSubmission): string {
    const refundCount = Number(row.refund_submission_count ?? 0);
    if (!Number.isFinite(refundCount) || refundCount <= 0) {
      return 'none';
    }
    const accept = Number(row.refund_accept_status);
    if (accept === 1 || row.status === 'paid') {
      return 'accepted';
    }
    if (accept === 2 || row.status === 'rejected') {
      return 'rejected';
    }
    return 'pending';
  }

  refundStatusLabel(row: UserSubmission): string {
    const key = this.refundStatusKey(row);
    if (key === 'accepted') return 'Accepted';
    if (key === 'rejected') return 'Rejected';
    if (key === 'pending') return 'Pending';
    return 'No refund';
  }

  fieldsFor(row: UserSubmission): DetailField[] {
    const answers = this.parseObject(row.submission);
    const answersByLabel = this.indexAnswersByLabel(answers);
    const elements = this.parseElements(row.form_json);
    if (elements.length) {
      const fields = elements
        .filter((el) => !['heading', 'divider', 'button', 'paragraph', 'html', 'section'].includes(el.type))
        .map((el) => {
          const matched = this.resolveAnswer(answers, answersByLabel, el.id, el.label, row);
          const value = this.answerValue(matched);
          const label = el.label || this.answerLabel(matched) || el.id;
          const image = this.isImageField(el.id, el.type, value, label);
          return {
            id: el.id,
            label,
            value: image ? this.resolveFormImageUrl(value) || value : value,
            image,
          };
        });
      // If fixed-id form schema does not match older submission keys, show raw answers.
      if (fields.every((field) => !field.value) && Object.keys(answers).length) {
        return this.fieldsFromAnswers(answers);
      }
      return fields;
    }
    const fromAnswers = this.fieldsFromAnswers(answers);
    if (fromAnswers.length) {
      return fromAnswers;
    }
    return this.fieldsFromRowColumns(row);
  }

  private fieldsFromAnswers(answers: Record<string, unknown>): DetailField[] {
    return Object.entries(answers).map(([id, answer]) => {
      const value = this.answerValue(answer);
      const answerType =
        answer && typeof answer === 'object' && answer !== null && 'type' in answer
          ? String((answer as { type?: unknown }).type || '')
          : '';
      const label = this.answerLabel(answer) || id;
      const image = this.isImageField(id, answerType, value, label);
      return {
        id,
        label,
        value: image ? this.resolveFormImageUrl(value) || value : value,
        image,
      };
    });
  }

  private fieldsFromRowColumns(row: UserSubmission): DetailField[] {
    const columns: { id: string; label: string; value: unknown }[] = [
      { id: 'order_id', label: 'Order Id', value: row.order_id },
      { id: 'order_amount', label: 'Order amount', value: row.order_amount ?? row.product_price },
      { id: 'reviewer_name', label: 'Reviewer Name', value: row.reviewer_name },
      { id: 'deal_type', label: 'Deal Type', value: row.deal_type },
      { id: 'less', label: 'Less', value: row.less },
    ];
    return columns
      .filter((col) => col.value != null && String(col.value) !== '')
      .map((col) => ({
        id: col.id,
        label: col.label,
        value: String(col.value),
        image: false,
      }));
  }

  private indexAnswersByLabel(
    answers: Record<string, unknown>,
  ): Map<string, unknown> {
    const map = new Map<string, unknown>();
    for (const answer of Object.values(answers)) {
      const label = this.normalizeLabel(this.answerLabel(answer));
      if (label && !map.has(label)) {
        map.set(label, answer);
      }
    }
    return map;
  }

  private resolveAnswer(
    answers: Record<string, unknown>,
    answersByLabel: Map<string, unknown>,
    id: string,
    label: string,
    row: UserSubmission,
  ): unknown {
    if (answers[id] != null) {
      return answers[id];
    }

    const normalized = this.normalizeLabel(label);
    if (normalized && answersByLabel.has(normalized)) {
      return answersByLabel.get(normalized);
    }

    // Legacy submissions used different field ids; match common fixed labels loosely.
    for (const [answerLabel, answer] of answersByLabel.entries()) {
      if (
        (normalized.includes('order id') && answerLabel.includes('order id')) ||
        (normalized.includes('order amount') &&
          (answerLabel.includes('order amt') || answerLabel.includes('order amount'))) ||
        (normalized.includes('reviewer') && answerLabel.includes('reviewer')) ||
        (normalized.includes('deal type') && answerLabel.includes('deal type')) ||
        (normalized === 'less' && answerLabel === 'less')
      ) {
        return answer;
      }
    }

    return this.columnFallback(id, label, row);
  }

  private columnFallback(id: string, label: string, row: UserSubmission): unknown {
    const key = id.toLowerCase();
    const normalized = this.normalizeLabel(label);
    if (key.includes('order_id') || normalized.includes('order id')) {
      return row.order_id ?? null;
    }
    if (key.includes('order_amount') || normalized.includes('order amount')) {
      return row.order_amount ?? row.product_price ?? null;
    }
    if (key.includes('reviewer') || normalized.includes('reviewer')) {
      return row.reviewer_name ?? null;
    }
    if (key.includes('deal_type') || normalized.includes('deal type')) {
      return row.deal_type ?? null;
    }
    if (key === 'fixed_less' || key === 'less' || normalized === 'less') {
      return row.less ?? null;
    }
    return null;
  }

  private normalizeLabel(label: string | undefined): string {
    return String(label || '')
      .toLowerCase()
      .replace(/[\[\]()]/g, ' ')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private load(page: number): void {
    if (!this.token || !this.userId) {
      this.loading = false;
      this.error = 'Sign in to view this user.';
      return;
    }
    this.loading = true;
    this.error = '';
    const request =
      this.roleId === ENTITY_TYPE_IDS.MEDIATOR
        ? this.api.getMediatorUserSubmissions(this.token, this.userId, page, this.perPage, this.productFilter)
        : this.api.getCompanyUserSubmissions(this.token, this.userId, page, this.perPage, this.productFilter);

    request.subscribe({
      next: (res: any) => {
        const payload = res?.data ?? {};
        this.user = payload.user ?? null;
        this.connectStatus = Number(payload.connect?.status ?? 0);
        this.connectNote = String(payload.connect?.note ?? '');
        this.rows = Array.isArray(payload.data) ? payload.data : [];
        this.products = Array.isArray(payload.products) ? payload.products : [];
        const pagination = payload.pagination ?? {};
        this.page = Number(pagination.page ?? page);
        this.perPage = Number(pagination.per_page ?? this.perPage);
        this.total = Number(pagination.total ?? this.rows.length);
        this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.user = null;
        this.rows = [];
        this.loading = false;
        this.error = err?.error?.message || 'Could not load user submissions.';
        this.cdr.markForCheck();
      },
    });
  }

  private parseObject(value: unknown): Record<string, unknown> {
    if (!value) return {};
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
      } catch {
        return {};
      }
    }
    return typeof value === 'object' ? (value as Record<string, unknown>) : {};
  }

  private parseElements(formJson: unknown): { id: string; type: string; label: string }[] {
    const raw = this.parseObject(formJson);
    const list = Array.isArray(formJson)
      ? formJson
      : Array.isArray((raw as { elements?: unknown }).elements)
        ? (raw as { elements: unknown[] }).elements
        : Array.isArray(formJson)
          ? formJson
          : Object.keys(raw).length && Array.isArray(formJson)
            ? formJson
            : Array.isArray(formJson)
              ? formJson
              : (() => {
                  if (typeof formJson === 'string') {
                    try {
                      const parsed = JSON.parse(formJson);
                      return Array.isArray(parsed) ? parsed : [];
                    } catch {
                      return [];
                    }
                  }
                  return Array.isArray(formJson) ? formJson : [];
                })();

    let elements: unknown[] = [];
    if (Array.isArray(formJson)) {
      elements = formJson;
    } else if (typeof formJson === 'string') {
      try {
        const parsed = JSON.parse(formJson);
        elements = Array.isArray(parsed) ? parsed : [];
      } catch {
        elements = [];
      }
    } else if (formJson && typeof formJson === 'object' && Array.isArray((formJson as { elements?: unknown }).elements)) {
      elements = (formJson as { elements: unknown[] }).elements;
    }

    return elements
      .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
      .map((item) => ({
        id: String(item['id'] ?? ''),
        type: String(item['type'] ?? 'text'),
        label: String(item['label'] ?? ''),
      }))
      .filter((item) => item.id);
  }

  private answerValue(answer: unknown): string {
    if (answer == null) return '';
    if (typeof answer === 'string' || typeof answer === 'number' || typeof answer === 'boolean') {
      return String(answer);
    }
    if (typeof answer === 'object') {
      const value = (answer as { value?: unknown }).value;
      if (Array.isArray(value)) {
        return value.map(String).join(', ');
      }
      if (value == null) return '';
      return String(value);
    }
    return '';
  }

  private answerLabel(answer: unknown): string {
    if (answer && typeof answer === 'object' && 'label' in answer) {
      return String((answer as { label?: unknown }).label ?? '');
    }
    return '';
  }

  isHttpUrl(value: string | null | undefined): boolean {
    return /^https?:\/\//i.test(String(value || '').trim());
  }

  private isImageField(id: string, type: string, value: string, label = ''): boolean {
    if (/review\s*link/i.test(`${id} ${label}`.replace(/[_-]+/g, ' '))) {
      return false;
    }
    const kind = type.toLowerCase();
    if (kind.includes('image') || kind === 'file' || kind === 'image_upload') {
      return !!value.trim();
    }
    if (/image_upload|photo|screenshot|image/i.test(id) && value.trim() !== '') {
      return true;
    }
    return (
      /^https?:\/\/\S+\.(png|jpe?g|gif|webp|bmp|svg)(\?\S*)?$/i.test(value) ||
      /\.(png|jpe?g|gif|webp|bmp|svg)(\?\S*)?$/i.test(value)
    );
  }

  private resolveFormImageUrl(value: string): string | null {
    const trimmed = String(value || '').trim();
    if (!trimmed) {
      return null;
    }
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
      return trimmed;
    }
    const apiBase = environment.apiBaseUrl.endsWith('/')
      ? environment.apiBaseUrl
      : `${environment.apiBaseUrl}/`;
    const imageBase = environment.imageBaseUrl.endsWith('/')
      ? environment.imageBaseUrl
      : `${environment.imageBaseUrl}/`;
    const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
    const uploadsMatch = normalized.match(/(?:^|\/)(uploads\/.+)$/i);
    if (uploadsMatch?.[1]) {
      return `${apiBase}${uploadsMatch[1]}`;
    }
    if (normalized.includes('/')) {
      return `${imageBase}${normalized.replace(/^uploads\//i, '')}`;
    }
    return `${imageBase}${IMAGE_FOLDERS.FORM_IMAGES}/${normalized}`;
  }
}
