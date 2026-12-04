import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  IMAGE_FOLDERS,
  STORAGE_KEYS,
} from '../../../../constants/app.constants';
import { Apiservice } from '../../../../services/apiservice';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { environment } from '../../../../environments/environment';
import {
  buildPageNumbers,
  getPaginationRedirectPage,
  PaginatedListView,
  PaginatedPageMeta,
  parsePaginatedResponse,
  showingFrom,
  showingTo,
} from '../products/products-pagination.model';

export interface SubmissionFieldColumn {
  key: string;
  label: string;
  source: 'submission' | 'refund_submission_text';
}

@Component({
  selector: 'app-submission',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './submission.html',
  styleUrl: './submission.css',
})
export class Submission implements OnInit {
  token: any =
    getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token || null;
  promote_id: any = '';
  productId: string | number | null = null;
  submissions: any[] = [];
  formFieldColumns: SubmissionFieldColumn[] = [];
  refundFieldColumns: SubmissionFieldColumn[] = [];
  isRefundSubmission = false;
  loading = true;
  loadError = '';
  role: number | null = null;
  excelDownloading = false;

  currentPage = 1;
  lastPage = 1;
  totalSubmissions = 0;
  perPage = 0;

  refundReviewUpdatingId: string | number | null = null;
  showRefundReviewOverlay = false;
  refundReviewAction: 'accept' | 'reject' | null = null;
  refundReviewTarget: {
    id?: string | number;
    refund_submission_id?: string | number;
  } | null = null;
  refundReviewRemark = '';
  refundReviewImageFile: File | null = null;
  refundReviewImagePreview: string | null = null;
  refundReviewSubmitting = false;

  readonly imageBaseUrl = environment.imageBaseUrl;
  ENTITY_TYPE_IDS = ENTITY_TYPE_IDS;

  constructor(
    private apiService: Apiservice,
    private cdr: ChangeDetectorRef,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    const storedRole = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
    this.role =
      storedRole != null && storedRole !== ''
        ? Number(storedRole)
        : null;

    this.route.params.subscribe((params) => {
      this.promote_id = params['id'];
      this.isRefundSubmission =
        this.route.snapshot.routeConfig?.path === 'refund/submission/:id';

      if (!this.promote_id) {
        this.loading = false;
        this.loadError = 'Product not found.';
        this.cdr.detectChanges();
        return;
      }

      if (!this.token) {
        this.loading = false;
        this.loadError = 'Please log in to view submissions.';
        this.cdr.detectChanges();
        return;
      }

      this.currentPage = 1;
      this.loadSubmissions(1);
    });
  }

  get pageTitle(): string {
    return this.isRefundSubmission ? 'Refund Submissions' : 'Form Submissions';
  }

  get isUserRole(): boolean {
    return this.role === ENTITY_TYPE_IDS.USER;
  }

  get isCompany(): boolean {
    return this.role === ENTITY_TYPE_IDS.COMPANY;
  }

  get isMediator(): boolean {
    return this.role === ENTITY_TYPE_IDS.MEDIATOR;
  }

  get showActionsColumn(): boolean {
    return !this.isRefundSubmission && this.isUserRole;
  }

  get showRefundReviewColumn(): boolean {
    return (
      !this.isRefundSubmission && (this.isCompany || this.isMediator)
    );
  }

  get showExcelDownload(): boolean {
    return (
      !this.isRefundSubmission &&
      this.role != null &&
      this.role <= ENTITY_TYPE_IDS.MEDIATOR &&
      this.productId != null
    );
  }

  get submissionPaginator(): PaginatedListView {
    return {
      loading: this.loading,
      total: this.totalSubmissions,
      currentPage: this.currentPage,
      lastPage: this.lastPage,
      perPage: this.perPage,
      pageNumbers: buildPageNumbers(this.currentPage, this.lastPage),
      showingFrom: showingFrom(
        this.totalSubmissions,
        this.currentPage,
        this.perPage
      ),
      showingTo: showingTo(
        this.totalSubmissions,
        this.currentPage,
        this.perPage,
        this.submissions.length
      ),
      itemLabel: 'submissions',
      goToPage: (page) => this.goToPage(page),
    };
  }

  canRequestRefund(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
  }): boolean {
    if (!this.isUserRole) {
      return false;
    }
    // First refund, or re-apply after rejection (accept_status = 2).
    if (this.refundCount(s) === 0) {
      return true;
    }
    return this.getRefundAcceptStatus(s) === 2;
  }

  canViewRefund(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
  }): boolean {
    if (this.canRequestRefund(s) && this.isRefundRejected(s)) {
      return false;
    }
    return this.refundCount(s) > 0;
  }

  getRefundSubmissionCount(s: { refund_submission_count?: unknown }): number {
    return this.refundCount(s);
  }

  private refundCount(s: { refund_submission_count?: unknown }): number {
    const n = Number(s.refund_submission_count);
    return Number.isFinite(n) ? n : 0;
  }

  goBackToProducts(): void {
    this.router.navigate(['/products']);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage || page === this.currentPage) {
      return;
    }
    this.loadSubmissions(page);
  }

  rowNumber(index: number): number {
    if (!this.perPage) {
      return index + 1;
    }
    return (this.currentPage - 1) * this.perPage + index + 1;
  }

  getSubmissionColumnValue(
    submission: Record<string, unknown>,
    col: SubmissionFieldColumn
  ): string {
    const field = this.getSubmissionField(submission, col);
    if (field == null) {
      return '—';
    }
    if (typeof field === 'object' && field !== null && 'value' in field) {
      return this.formatValue((field as { value: unknown }).value);
    }
    return this.formatValue(field);
  }

  getSubmissionColumnImageUrl(
    submission: Record<string, unknown>,
    col: SubmissionFieldColumn
  ): string | null {
    const field = this.getSubmissionField(submission, col);
    if (field == null) {
      return null;
    }
    const value =
      typeof field === 'object' && field !== null && 'value' in field
        ? (field as { value: unknown }).value
        : field;
    const type =
      typeof field === 'object' && field !== null && 'type' in field
        ? String((field as { type: unknown }).type || '')
        : '';
    return this.resolveSubmissionImageUrl(col.key, col.label, type, value);
  }

  private getSubmissionField(
    submission: Record<string, unknown>,
    col: SubmissionFieldColumn
  ): unknown {
    const payload =
      col.source === 'refund_submission_text'
        ? submission['refund_submission_text']
        : submission['submission'];
    const data = this.parseSubmissionPayload(payload);
    return data[col.key];
  }

  private isReviewLinkField(key: string, label: string): boolean {
    return /review\s*link/i.test(`${key} ${label}`.replace(/[_-]+/g, ' '));
  }

  getSubmissionColumnLinkUrl(
    submission: Record<string, unknown>,
    col: SubmissionFieldColumn
  ): string | null {
    if (this.getSubmissionColumnImageUrl(submission, col)) {
      return null;
    }
    const value = this.getSubmissionColumnValue(submission, col).trim();
    if (!value || value === '—') {
      return null;
    }
    if (/^https?:\/\//i.test(value)) {
      return value;
    }
    if (
      this.isReviewLinkField(col.key, col.label) &&
      /^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(value)
    ) {
      return `https://${value}`;
    }
    return null;
  }

  private resolveSubmissionImageUrl(
    key: string,
    label: string,
    type: string,
    value: unknown
  ): string | null {
    const text = value == null ? '' : String(value).trim();
    if (!text || text === '—') {
      return null;
    }
    // Review link must stay a clickable URL, never an image preview.
    if (this.isReviewLinkField(key, label)) {
      return null;
    }
    const kind = String(type || '').toLowerCase();
    const looksLikeImage =
      kind.includes('image') ||
      kind === 'file' ||
      kind === 'image_upload' ||
      /image_upload|photo|screenshot|image/i.test(`${key} ${label}`) ||
      /\.(png|jpe?g|gif|webp|bmp|svg)(\?\S*)?$/i.test(text);
    if (!looksLikeImage) {
      return null;
    }
    if (/^https?:\/\//i.test(text) || text.startsWith('data:')) {
      return text;
    }
    const apiBase = environment.apiBaseUrl.endsWith('/')
      ? environment.apiBaseUrl
      : `${environment.apiBaseUrl}/`;
    const imageBase = this.imageBaseUrl.endsWith('/')
      ? this.imageBaseUrl
      : `${this.imageBaseUrl}/`;
    const normalized = text.replace(/\\/g, '/').replace(/^\/+/, '');
    const uploadsMatch = normalized.match(/(?:^|\/)(uploads\/.+)$/i);
    if (uploadsMatch?.[1]) {
      return `${apiBase}${uploadsMatch[1]}`;
    }
    if (normalized.includes('/')) {
      return `${imageBase}${normalized.replace(/^uploads\//i, '')}`;
    }
    const folder =
      kind.includes('refund') || /refund/i.test(`${key} ${label}`)
        ? IMAGE_FOLDERS.REFUNDS
        : IMAGE_FOLDERS.FORM_IMAGES;
    return `${imageBase}${folder}/${normalized}`;
  }

  submissionLessLabel(s: { less?: unknown; promote_less?: unknown }): string {
    const value = s.less ?? s.promote_less;
    if (value == null || value === '') {
      return '—';
    }
    return String(value);
  }

  getRefundAcceptStatus(s: {
    refund_accept_status?: unknown;
  }): number | null {
    const n = Number(s.refund_accept_status);
    if (!Number.isFinite(n)) {
      return null;
    }
    return n;
  }

  isRefundAccepted(s: { refund_accept_status?: unknown }): boolean {
    return this.getRefundAcceptStatus(s) === 1;
  }

  isRefundRejected(s: { refund_accept_status?: unknown }): boolean {
    return this.getRefundAcceptStatus(s) === 2;
  }

  isRefundPending(s: {
    refund_accept_status?: unknown;
    refund_submission_count?: unknown;
  }): boolean {
    return this.getRefundAcceptStatus(s) === 0 && this.refundCount(s) === 1;
  }

  getRefundStatusKey(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
  }): 'none' | 'under_review' | 'refunded' | 'refund_rejected' {
    if (this.getRefundSubmissionCount(s) <= 0) {
      return 'none';
    }
    const status = this.getRefundAcceptStatus(s);
    if (status === 1) {
      return 'refunded';
    }
    if (status === 2) {
      return 'refund_rejected';
    }
    return 'under_review';
  }

  getRefundStatusLabel(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
  }): string {
    const key = this.getRefundStatusKey(s);
    if (key === 'none') {
      return '—';
    }
    if (key === 'refunded') {
      return 'Accepted';
    }
    if (key === 'refund_rejected') {
      return 'Rejected';
    }
    return 'Pending';
  }

  getRefundAcceptStatusLabel(s: {
    refund_accept_status?: unknown;
  }): string {
    const status = this.getRefundAcceptStatus(s);
    if (status === 1) {
      return 'Accepted';
    }
    if (status === 2) {
      return 'Rejected';
    }
    return status != null ? String(status) : '—';
  }

  getRefundAcceptRejectRemark(s: {
    refund_accept_reject_remark?: unknown;
  }): string {
    const remark = s.refund_accept_reject_remark;
    if (remark == null || remark === '') {
      return '—';
    }
    return String(remark);
  }

  getRefundAcceptRejectScreenshotUrl(s: {
    refund_accept_reject_screenshot?: unknown;
  }): string | null {
    const screenshot = s.refund_accept_reject_screenshot;
    if (screenshot == null || screenshot === '') {
      return null;
    }
    const path = String(screenshot);
    if (/^https?:\/\//i.test(path)) {
      return path;
    }
    const base = this.imageBaseUrl.endsWith('/')
      ? this.imageBaseUrl
      : `${this.imageBaseUrl}/`;
    if (path.startsWith('uploads/')) {
      return base.replace(/uploads\/?$/, '') + path;
    }
    return `${base}${IMAGE_FOLDERS.REFUNDS}/${path}`;
  }

  canReviewRefund(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
    promoter_type?: unknown;
    promoted_by_type?: unknown;
  }): boolean {
    if (!this.showRefundReviewColumn || this.getRefundSubmissionCount(s) !== 1) {
      return false;
    }
    if (!this.isOwnPromotion(s)) {
      return false;
    }
    const status = this.getRefundAcceptStatus(s);
    return status !== 1 && status !== 2;
  }

  /** Accept/reject only when this login promoted the submission. */
  isOwnPromotion(s: {
    promoter_type?: unknown;
    promoted_by_type?: unknown;
  }): boolean {
    const type = String(s?.promoter_type ?? s?.promoted_by_type ?? '')
      .trim()
      .toLowerCase();
    if (this.isCompany) {
      return type === 'company';
    }
    if (this.isMediator) {
      return type === 'mediator';
    }
    return false;
  }

  isRefundReviewUpdating(s: { id?: string | number }): boolean {
    return (
      this.refundReviewSubmitting &&
      this.refundReviewUpdatingId != null &&
      this.refundReviewUpdatingId === s.id
    );
  }

  get refundReviewOverlayTitle(): string {
    return this.refundReviewAction === 'accept'
      ? 'Accept Refund'
      : 'Reject Refund';
  }

  acceptRefund(s: {
    id?: string | number;
    refund_submission_id?: string | number;
  }): void {
    this.openRefundReviewOverlay(s, 'accept');
  }

  rejectRefund(s: {
    id?: string | number;
    refund_submission_id?: string | number;
  }): void {
    this.openRefundReviewOverlay(s, 'reject');
  }

  openRefundReviewOverlay(
    s: { id?: string | number; refund_submission_id?: string | number },
    action: 'accept' | 'reject'
  ): void {
    this.refundReviewTarget = s;
    this.refundReviewAction = action;
    this.refundReviewRemark = '';
    this.refundReviewImageFile = null;
    this.refundReviewImagePreview = null;
    this.showRefundReviewOverlay = true;
  }

  closeRefundReviewOverlay(): void {
    if (this.refundReviewSubmitting) {
      return;
    }
    this.showRefundReviewOverlay = false;
    this.refundReviewAction = null;
    this.refundReviewTarget = null;
    this.refundReviewRemark = '';
    this.refundReviewImageFile = null;
    this.refundReviewImagePreview = null;
  }

  onRefundReviewImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.refundReviewImageFile = file;
    this.refundReviewImagePreview = file ? URL.createObjectURL(file) : null;
  }

  submitRefundReview(): void {
    if (!this.refundReviewTarget || !this.refundReviewAction) {
      return;
    }

    const remark = this.refundReviewRemark.trim();
    if (!remark) {
      alert('Please enter a remark.');
      return;
    }

    this.reviewRefund(
      this.refundReviewTarget,
      this.refundReviewAction,
      remark,
      this.refundReviewImageFile
    );
  }

  private reviewRefund(
    s: { id?: string | number; refund_submission_id?: string | number },
    action: 'accept' | 'reject',
    remark: string,
    imageFile: File | null = null
  ): void {
    const submissionId = s.refund_submission_id ?? s.id;
    if (!submissionId) {
      alert('Refund submission not found.');
      return;
    }

    const payload = new FormData();
    payload.append('id', String(submissionId));
    if (s.id != null) {
      payload.append('form_submission_id', String(s.id));
    }
    payload.append('remark', remark);
    if (action === 'accept' && imageFile) {
      payload.append('image', imageFile);
      payload.append('status', '1');
    } else if (action === 'reject') {
      payload.append('status', '2');
    }

    this.refundReviewUpdatingId = s.id ?? submissionId;
    this.refundReviewSubmitting = true;
    const api$ =
      action === 'accept'
        ? this.isMediator
          ? this.apiService.acceptRefundSubmissionMediator(this.token, payload)
          : this.apiService.acceptRefundSubmission(this.token, payload)
        : this.isMediator
          ? this.apiService.rejectRefundSubmissionMediator(this.token, payload)
          : this.apiService.rejectRefundSubmission(this.token, payload);

    api$.subscribe({
      next: () => {
        this.refundReviewUpdatingId = null;
        this.refundReviewSubmitting = false;
        this.closeRefundReviewOverlay();
        this.loadSubmissions(this.currentPage);
        this.cdr.detectChanges();
      },
      error: (error: unknown) => {
        console.error(error);
        this.refundReviewUpdatingId = null;
        this.refundReviewSubmitting = false;
        const err = error as { error?: { message?: string }; message?: string };
        alert(
          err?.error?.message ||
            err?.message ||
            `Failed to ${action} refund.`
        );
        this.cdr.detectChanges();
      },
    });
  }

  private loadSubmissions(page: number = this.currentPage): void {
    this.loading = true;
    this.loadError = '';

    const perPage = this.perPage || undefined;
    let api$: Observable<unknown>;

    if (this.role === ENTITY_TYPE_IDS.USER) {
      api$ = this.isRefundSubmission
        ? this.apiService.getUserFromRefundSubmission(
            this.token,
            this.promote_id,
            page,
            perPage
          )
        : this.apiService.getUserFromSubmission(
            this.token,
            this.promote_id,
            page,
            perPage
          );
    } else if (this.role === ENTITY_TYPE_IDS.MEDIATOR) {
      api$ = this.isRefundSubmission
        ? this.apiService.getCompanyAndMediatorFromRefundSubmission(
            this.token,
            this.promote_id,
            page,
            perPage
          )
        : this.apiService.getMediatorFromSubmission(
            this.token,
            this.promote_id,
            page,
            perPage
          );
    } else {
      api$ = this.isRefundSubmission
        ? this.apiService.getCompanyAndMediatorFromRefundSubmission(
            this.token,
            this.promote_id,
            page,
            perPage
          )
        : this.apiService.getFormSubmissions(
            this.token,
            this.promote_id,
            page,
            perPage
          );
    }

    api$.subscribe({
      next: (res: any) => {
        const parsed = parsePaginatedResponse(res, page);
        const redirect = getPaginationRedirectPage(parsed, page);
        if (redirect !== null) {
          this.loadSubmissions(redirect);
          return;
        }
        this.extractSubmissionHeads(res);
        this.applySubmissionPage(parsed);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err) => this.handleLoadError(err),
    });
  }

  private applySubmissionPage(parsed: PaginatedPageMeta): void {
    const data = parsed.items;
    for (let i = 0; i < data.length; i++) {
      data[i].submission = this.parseSubmissionPayload(data[i].submission);
      data[i].refund_submission_text = this.parseSubmissionPayload(
        data[i].refund_submission_text
      );
      if (this.productId == null && data[i].product_id != null) {
        this.productId = data[i].product_id;
      }
    }

    this.submissions = data;
    this.currentPage = parsed.currentPage;
    this.lastPage = parsed.lastPage;
    this.totalSubmissions = parsed.total;
    this.perPage = parsed.perPage;
    this.ensureSubmissionFieldColumns();
  }

  private extractSubmissionHeads(res: unknown): void {
    const payload = (res as { data?: Record<string, unknown> })?.data;
    this.formFieldColumns = this.normalizeHeads(
      payload?.['form_heads'],
      'submission'
    );
    this.refundFieldColumns = this.normalizeHeads(
      payload?.['form_submission_heads'],
      'refund_submission_text'
    );
  }

  private ensureSubmissionFieldColumns(): void {
    if (!this.formFieldColumns.length) {
      this.formFieldColumns = this.inferColumnsFromSubmissions('submission');
    }
    if (!this.refundFieldColumns.length) {
      this.refundFieldColumns = this.inferColumnsFromSubmissions(
        'refund_submission_text'
      );
    }
  }

  private normalizeHeads(
    heads: unknown,
    source: SubmissionFieldColumn['source']
  ): SubmissionFieldColumn[] {
    if (!heads) {
      return [];
    }

    if (Array.isArray(heads)) {
      return heads.map((head, index) => {
        if (typeof head === 'string') {
          return { key: head, label: head, source };
        }
        if (head && typeof head === 'object') {
          const h = head as Record<string, unknown>;
          const key = String(h['key'] ?? h['id'] ?? h['name'] ?? index);
          const label = String(
            h['label'] ?? h['title'] ?? h['head'] ?? h['key'] ?? key
          );
          return { key, label, source };
        }
        return { key: String(index), label: String(head), source };
      });
    }

    if (typeof heads === 'object') {
      return Object.entries(heads as Record<string, unknown>).map(
        ([key, label]) => ({
          key,
          label: String(label),
          source,
        })
      );
    }

    return [];
  }

  private inferColumnsFromSubmissions(
    source: SubmissionFieldColumn['source']
  ): SubmissionFieldColumn[] {
    const columns: SubmissionFieldColumn[] = [];
    const seen = new Set<string>();
    const fieldName =
      source === 'submission' ? 'submission' : 'refund_submission_text';

    for (const s of this.submissions) {
      const sub = s[fieldName] as Record<string, unknown> | undefined;
      if (!sub || typeof sub !== 'object') {
        continue;
      }
      for (const key of Object.keys(sub)) {
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        const field = sub[key];
        let label = key;
        if (
          field &&
          typeof field === 'object' &&
          field !== null &&
          'label' in field
        ) {
          label = String((field as { label: unknown }).label);
        }
        columns.push({ key, label, source });
      }
    }

    return columns;
  }

  private parseSubmissionPayload(data: unknown): Record<string, unknown> {
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : {};
      } catch {
        return {};
      }
    }
    if (data && typeof data === 'object') {
      return data as Record<string, unknown>;
    }
    return {};
  }

  private handleLoadError(error: any): void {
    console.error(error);
    this.submissions = [];
    this.formFieldColumns = [];
    this.refundFieldColumns = [];
    this.loadError =
      error?.error?.message ||
      error?.message ||
      'Failed to load submissions.';
    this.loading = false;
    this.cdr.detectChanges();
  }

  formatValue(value: any): string {
    if (value == null || value === '') {
      return '—';
    }
    if (Array.isArray(value)) {
      return value.join(', ');
    }
    return String(value);
  }

  refundSubmission(s: any): void {
    this.router.navigate(['/refundform', s.id]);
  }

  viewRefundSubmission(s: any): void {
    this.router.navigate(['/refund/submission', s.id]);
  }

  downloadSubmissionExcel(): void {
    if (!this.showExcelDownload || !this.productId || this.excelDownloading) {
      return;
    }

    this.excelDownloading = true;
    this.cdr.detectChanges();

    this.apiService.getProductSubmissionExcel(this.token, this.productId).subscribe({
      next: async (response) => {
        try {
          const blob = response.body;
          if (!blob) {
            throw new Error('Empty download response.');
          }
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          const disposition = response.headers.get('content-disposition') || '';
          const match = /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(
            disposition
          );
          anchor.href = url;
          anchor.download = match?.[1]
            ? match[1].replace(/['"]/g, '')
            : `submissions-${this.productId}.xlsx`;
          anchor.click();
          URL.revokeObjectURL(url);
        } catch (error) {
          console.error(error);
          alert('Failed to download Excel.');
        } finally {
          this.excelDownloading = false;
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        console.error(error);
        alert(
          error?.error?.message ||
            error?.message ||
            'Failed to download Excel.'
        );
        this.excelDownloading = false;
        this.cdr.detectChanges();
      },
    });
  }
}
