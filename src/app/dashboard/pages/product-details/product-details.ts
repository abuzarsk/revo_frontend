import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  STORAGE_KEYS,
  IMAGE_FOLDERS,
} from '../../../../constants/app.constants';
import { Apiservice } from '../../../../services/apiservice';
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
import { promptPromoteLess } from '../../promote-less';
import {
  PromoteOverlay,
  PromoteOverlayResult,
} from '../../promote-overlay/promote-overlay';

export interface SubmissionFieldColumn {
  key: string;
  label: string;
  source: 'submission' | 'refund_submission_text';
}
@Component({
  selector: 'app-product-details',
  standalone: true,
  imports: [CommonModule, FormsModule, PromoteOverlay],
  templateUrl: './product-details.html',
  styleUrl: './product-details.css',
})
export class ProductDetails implements OnInit, OnDestroy {
  token: any = null;
  role: number | null = null;
  productId = '';
  promoteOverlayOpen = false;
  promoteOverlaySubmitting = false;
  sheetOverlayOpen = false;
  sheetOverlaySubmitting = false;
  sheetInput = '';
  sheetError = '';
  //promoteId = '';
  product: any = null;
  loading = true;
  error = '';

  submissions: any[] = [];
  formFieldColumns: SubmissionFieldColumn[] = [];
  refundFieldColumns: SubmissionFieldColumn[] = [];
  submissionsLoading = false;
  submissionsError = '';
  excelDownloading = false;
  submissionCurrentPage = 1;
  submissionLastPage = 1;
  submissionTotal = 0;
  submissionPerPage = 0;
  promotionUpdating = false;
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
  promotedStatus = '';

  promoteId = '';
  readonly imageBaseUrl = environment.imageBaseUrl;
  ENTITY_TYPE_IDS = ENTITY_TYPE_IDS;
  copyToastVisible = false;
  copyToastMessage = '';
  copyToastSuccess = true;
  formLinkCopied = false;
  private copyToastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private apiService: Apiservice,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token || null;
    const storedRole = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
    const roleFromToken =
      tokenObj?.role ?? tokenObj?.default_role ?? tokenObj?.user?.default_role;
    this.role =
      storedRole != null && storedRole !== ''
        ? Number(storedRole)
        : roleFromToken != null && roleFromToken !== ''
          ? Number(roleFromToken)
          : null;

    this.route.params.subscribe((params) => {
      this.productId = params['id'];
      // Prefer promote_id from the URL whenever present (user promoted detail).
      this.promoteId = params['promote_id'] || this.promoteId || '';
      // if(this.promotedStatus == 'promoted'){
      //   this.promoteId = params['promote_id'];
      // }else{
      //   this.promoteId = this.productId;
      // }
      if (!this.productId) {
        this.loading = false;
        this.error = 'Product not found.';
        this.cdr.detectChanges();
        return;
      }
      if (!this.token) {
        this.loading = false;
        this.error = 'Please log in to view product details.';
        this.cdr.detectChanges();
        return;
      }

      this.loadProduct();

    //   if(this.isCompany || this.isMediator){
    //   //this.apiService.getPromoteIdFromProduct(this.token,this.productId).subscribe((res: any) => {
    //    // console.log(res);
    //     if(this.promotedStatus == 'unpromoted'){
    //       this.promoteId = '-1';
    //       this.promoteId = this.productId;
    //     }
    //     //this.promoteId = res.data.promote_id;
    //     this.loadProduct();

    //  // });
    //   }else{
    //     this.promoteId = this.productId;
    //     this.loadProduct();
    //   }
    });
  }

  ngOnDestroy(): void {
    if (this.copyToastTimer) {
      clearTimeout(this.copyToastTimer);
    }
  }

  get isCompany(): boolean {
    return this.role === ENTITY_TYPE_IDS.COMPANY;
  }

  get isMediator(): boolean {
    return this.role === ENTITY_TYPE_IDS.MEDIATOR;
  }

  get isUser(): boolean {
    return this.role === ENTITY_TYPE_IDS.USER;
  }

  /** Excel download is available for roles 1–3 (admin, company, mediator). */
  get showExcelDownload(): boolean {
    return this.role != null && this.role <= ENTITY_TYPE_IDS.MEDIATOR;
  }

  get submissionPaginator(): PaginatedListView {
    return {
      loading: this.submissionsLoading,
      total: this.submissionTotal,
      currentPage: this.submissionCurrentPage,
      lastPage: this.submissionLastPage,
      perPage: this.submissionPerPage,
      pageNumbers: buildPageNumbers(
        this.submissionCurrentPage,
        this.submissionLastPage
      ),
      showingFrom: showingFrom(
        this.submissionTotal,
        this.submissionCurrentPage,
        this.submissionPerPage
      ),
      showingTo: showingTo(
        this.submissionTotal,
        this.submissionCurrentPage,
        this.submissionPerPage,
        this.submissions.length
      ),
      itemLabel: 'submissions',
      goToPage: (page) => this.goToSubmissionPage(page),
    };
  }

  get photoUrl(): string | null {
    const photo =
      this.product?.photo ||
      this.product?.product_photo ||
      this.product?.product_image ||
      this.product?.image;
    return typeof photo === 'string' ? this.resolveMediaUrl(photo, 'products') : null;
  }

  get productLink(): string {
    return String(this.product?.product_link || this.product?.link || '').trim();
  }

  get displayCompany(): Record<string, unknown> | null {
    const source = this.product;
    if (!source || typeof source !== 'object') {
      return null;
    }
    const candidates = [
      source.company,
      source.company_details,
      source.company_info,
    ];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        return candidate as Record<string, unknown>;
      }
    }
    const flatCompany: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (!key.startsWith('company_') || value == null || value === '') {
        continue;
      }
      flatCompany[key.replace(/^company_/, '')] = value;
    }
    return Object.keys(flatCompany).length ? flatCompany : null;
  }

  get companyDisplayName(): string {
    const c = this.displayCompany;
    if (c) {
      return String(
        c['name'] ||
          c['company_name'] ||
          c['alias'] ||
          c['company_alias'] ||
          c['title'] ||
          this.productPromotedByLabel ||
          '—',
      );
    }
    return String(
      this.product?.company_name ||
        this.product?.company_alias ||
        this.productPromotedByLabel ||
        '—',
    );
  }

  get companyLogoUrl(): string | null {
    const c = this.displayCompany;
    const logo =
      (c &&
        (c['logo'] ||
          c['company_logo'] ||
          c['company_image'] ||
          c['image'] ||
          c['profile_pic'])) ||
      this.product?.company_image ||
      this.product?.company_logo ||
      this.product?.logo;
    if (typeof logo !== 'string' || !logo.trim()) {
      return null;
    }
    const role = Number(c?.['role'] ?? this.product?.role ?? 0);
    const type = String(
      this.product?.promoted_by_name?.type || this.product?.promoted_by_type || '',
    )
      .trim()
      .toLowerCase();
    const folder: 'companies' | 'mediators' =
      role === ENTITY_TYPE_IDS.MEDIATOR || type === 'mediator'
        ? 'mediators'
        : 'companies';
    return this.resolveMediaUrl(logo, folder);
  }

  private resolveMediaUrl(
    path: string,
    folder: 'products' | 'companies' | 'mediators',
  ): string | null {
    if (!path) {
      return null;
    }
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
      return path;
    }
    const base = this.imageBaseUrl.endsWith('/')
      ? this.imageBaseUrl
      : `${this.imageBaseUrl}/`;
    return `${base}${folder}/${path.startsWith('/') ? path.slice(1) : path}`;
  }

  get productMeta(): string {
    if (this.isUser) {
      const brand =
        this.product?.brand_name ||
        (this.product?.brand_id != null ? '#' + this.product.brand_id : '');
      return brand ? String(brand) : '';
    }
    const product = this.product;
    const nested = product?.promoted_by_name;
    const promoter =
      nested && typeof nested === 'object'
        ? String(nested.name || nested.alias || '').trim()
        : String(product?.promoter_name || product?.promoted_by || nested || '').trim();
    const typeRaw = String(
      (nested && typeof nested === 'object' ? nested.type : '') ||
        product?.promoted_by_type ||
        product?.promoter_type ||
        '',
    )
      .trim()
      .toLowerCase();
    const promoterType =
      typeRaw === 'mediator'
        ? 'Mediator'
        : typeRaw === 'company'
          ? 'Company'
          : typeRaw
            ? typeRaw.charAt(0).toUpperCase() + typeRaw.slice(1)
            : '';
    const parts = [
      product?.brand_name || (product?.brand_id != null ? '#' + product.brand_id : ''),
      promoter
        ? `Promoted by ${promoter}${promoterType ? ` (${promoterType})` : ''}`
        : product?.company_name || product?.company || '',
      product?.marketplace || product?.platform || product?.channel || '',
    ].filter((part) => part != null && String(part).trim() !== '');
    return parts.join(' · ');
  }

  get productDescription(): string {
    const value = this.product?.description ?? this.product?.product_description ?? '';
    return String(value || '').trim();
  }

  get categoryLabel(): string {
    const value =
      this.product?.category_name ||
      this.product?.category ||
      this.product?.product_category ||
      '';
    return String(value || '').trim();
  }

  get productRefundLabel(): string {
    const value = this.product?.refund_percent ?? this.product?.refund_percentage;
    if (value != null && value !== '') {
      const text = String(value);
      return text.includes('%') ? text : `${text}%`;
    }
    return String(this.product?.refund_submission_count || 0);
  }

  get productPromotedByLabel(): string {
    const nested = this.product?.promoted_by_name;
    if (nested && typeof nested === 'object') {
      return String(nested.name || nested.alias || '').trim();
    }
    return String(
      this.product?.promoter_name || this.product?.promoted_by || nested || '',
    ).trim();
  }

  get productPromoterTypeLabel(): string {
    const nested = this.product?.promoted_by_name;
    const raw = String(
      (nested && typeof nested === 'object' ? nested.type : '') ||
        this.product?.promoted_by_type ||
        this.product?.promoter_type ||
        '',
    )
      .trim()
      .toLowerCase();
    if (raw === 'mediator') return 'Mediator';
    if (raw === 'company') return 'Company';
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : '';
  }

  get productLessLabel(): string {
    const value = this.isMediator
      ? this.product?.mediator_less ?? this.product?.promote_less
      : this.isUser
        ? this.product?.promote_less ?? this.product?.less
        : this.product?.promote_less ?? this.product?.less ?? this.product?.company_less;
    return this.formatLessAmount(value);
  }

  get companyLessLabel(): string {
    return this.formatLessAmount(this.product?.company_less ?? this.product?.less);
  }

  private formatLessAmount(value: unknown): string {
    if (value == null || value === '') {
      return '';
    }
    const num = Number(value);
    if (!Number.isFinite(num)) {
      return String(value);
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(num);
  }

  /** Product-wide used capacity (submissions + default completed). */
  get usedOrderCapacity(): number {
    return (
      Number(
        this.product?.total_submission_count ?? this.product?.submission_count ?? 0,
      ) + Number(this.product?.default_completed_order ?? 0)
    );
  }

  get isOrderLimitReached(): boolean {
    const limit = Number(this.product?.order_limit ?? 0);
    return limit > 0 && this.usedOrderCapacity >= limit;
  }

  get canOpenForm(): boolean {
    if (!this.isUser || !this.product || this.isOrderLimitReached) {
      return false;
    }
    const max = Number(this.product.max_submission_by_one ?? 0);
    return max > 0 && max > Number(this.userSubmissionCount || 0);
  }

  get capacityRemainingLabel(): string {
    const limitRaw = this.product?.order_limit;
    if (limitRaw == null || limitRaw === '') {
      return '—';
    }
    const limit = Number(limitRaw);
    if (!Number.isFinite(limit)) {
      return String(limitRaw);
    }
    return `${Math.max(limit - this.usedOrderCapacity, 0)} / ${limit}`;
  }

  get promotionLabel(): string {
    const status = this.promoteStatus;
    if (status === 1) {
      return 'Promoted';
    }
    if (status === 2) {
      return 'Demoted';
    }
    return 'Not promoted';
  }

  get promoteStatus(): number {
    const raw = this.product?.promote_status ?? 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }

  get showPromoteButton(): boolean {
    return this.promoteStatus === 0;
  }

  get showDemoteButton(): boolean {
    return this.promoteStatus === 1;
  }

  companyPromotionLabel(status: number): string {
    if (status === 1) {
      return 'Promoted';
    }
    if (status === 2) {
      return 'Demoted';
    }
    return 'Not promoted';
  }

  get formStatusLabel(): string {
    const status = this.product?.form_status;
    if (status === 1 || status === '1') return 'Published';
    if (status === 0 || status === '0') return 'Draft';
    return status != null ? String(status) : '—';
  }

  get refundFormStatusLabel(): string {
    const status = this.product?.refund_form_status;
    if (status === 1 || status === '1') return 'Published';
    if (status === 0 || status === '0') return 'Draft';
    return status != null ? String(status) : '—';
  }

  goBack(): void {
    this.router.navigate(['/products']);
  }

  goToSubmissionPage(page: number): void {
    if (
      page < 1 ||
      page > this.submissionLastPage ||
      page === this.submissionCurrentPage
    ) {
      return;
    }
    this.loadSubmissions(page);
  }

  submissionRowNumber(index: number): number {
    if (!this.submissionPerPage) {
      return index + 1;
    }
    return (this.submissionCurrentPage - 1) * this.submissionPerPage + index + 1;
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

  formatValue(value: unknown): string {
    if (value == null || value === '') {
      return '—';
    }
    if (Array.isArray(value)) {
      return value.join(', ');
    }
    return String(value);
  }

  canRequestRefund(s: {
    refund_submission_count?: unknown;
    refund_accept_status?: unknown;
  }): boolean {
    if (!this.isUser) {
      return false;
    }
    // First refund, or re-apply after rejection (accept_status = 2).
    if (this.refundCount(s) === 0) {
      return true;
    }
    return this.getRefundAcceptStatus(s) === 2;
  }

  refundSubmission(s: { id?: string | number }): void {
    if (!s.id) {
      return;
    }
    this.router.navigate(['/refundform', s.id]);
  }

  private refundCount(s: { refund_submission_count?: unknown }): number {
    const n = Number(s.refund_submission_count);
    return Number.isFinite(n) ? n : 0;
  }

  getRefundSubmissionCount(s: { refund_submission_count?: unknown }): number {
    return this.refundCount(s);
  }

  get showRefundReviewColumn(): boolean {
    return this.isCompany || this.isMediator;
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
 
  isRefundPending(s: { refund_accept_status?: unknown, refund_submission_count?: unknown }): boolean {
    return this.getRefundAcceptStatus(s) === 0 && s.refund_submission_count == 1;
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
    refund_submission_id?: unknown;
    promoter_type?: unknown;
    promoted_by_type?: unknown;
    submission_channel?: unknown;
  }): boolean {
    const hasRefund =
      this.getRefundSubmissionCount(s) >= 1 ||
      (s.refund_submission_id != null && String(s.refund_submission_id) !== '' && String(s.refund_submission_id) !== '0');
    if (!this.showRefundReviewColumn || !hasRefund) {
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
    submission_channel?: unknown;
    promoted_by_name?: { type?: unknown } | null;
  }): boolean {
    const nestedType = s?.promoted_by_name && typeof s.promoted_by_name === 'object'
      ? s.promoted_by_name.type
      : '';
    const type = String(s?.promoter_type ?? s?.promoted_by_type ?? nestedType ?? '')
      .trim()
      .toLowerCase();
    const channel = String(s?.submission_channel ?? '')
      .trim()
      .toLowerCase();
    if (this.isCompany) {
      if (type === 'mediator') {
        return false;
      }
      // Company promote, Direct channel, or legacy rows with empty promoter type.
      return type === 'company' || type === '' || channel === 'direct';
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
    }else if(action === 'reject'){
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
        this.loadSubmissions(this.submissionCurrentPage);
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

  /** promote_id used by submission list APIs */
  private get submissionLookupId(): string | number | null {
    if (this.isUser) {
      return this.promoteId || this.product?.promote_id || null;
    }
    return (
      this.product?.promote_id ??
      this.promoteId ??
      null
    );
  }

  private loadProduct(): void {
    this.loading = true;
    this.error = '';

    var api$:any = null;
    if(this.isMediator){
      api$ = this.apiService.getMediatorProductsById(this.token, this.productId);
    }else if(this.isCompany){
      api$ = this.apiService.getCompanyProductById(this.token, this.productId);
    }else if (this.promoteId) {
      api$ = this.apiService.getProductById(this.token, this.promoteId);
    } else {
      this.loading = false;
      this.error = 'Product not found.';
      this.cdr.detectChanges();
      return;
    }
    
    // const api$ =
    //   this.isCompany
    //     ? this.apiService.getCompanyProductById(this.token, this.productId)
    //     : (this.isMediator ? this.apiService.getMediatorProductsById(this.token, this.productId) : this.apiService.getProductById(this.token, this.productId));

    api$.subscribe({
      next: (res: any) => {
        this.product = this.extractProduct(res);
        if (!this.product) {
          this.error = 'Product not found.';
          this.loading = false;
          this.cdr.detectChanges();
          return;
        }
        if (this.product?.promote_id != null && this.product.promote_id !== '') {
          this.promoteId = String(this.product.promote_id);
        }
        this.loading = false;
        this.promotionUpdating = false;
        this.submissionCurrentPage = 1;
        this.loadSubmissions(1);
        this.cdr.detectChanges();
      },
      error: (err: unknown) => {
        console.error(err);
        this.product = null;
        const error = err as { error?: { message?: string }; message?: string };
        this.error =
          error?.error?.message ||
          error?.message ||
          'Failed to load product details.';
        this.loading = false;
        this.promotionUpdating = false;
        this.cdr.detectChanges();
      },
    });
  }

  userSubmissionCount:any=0;
  private loadSubmissions(page: number = this.submissionCurrentPage): void {
    // Form-submission APIs are keyed by promote_id, not product id.
    const submissionKey = this.submissionLookupId;
    if (!this.token || !submissionKey) {
      return;
    }

    this.submissionsLoading = true;
    this.submissionsError = '';

    const perPage = this.submissionPerPage || undefined;
    let api$: Observable<unknown>;

    if (this.isUser) {
      api$ = this.apiService.getUserFromSubmission(
        this.token,
        submissionKey,
        page,
        perPage
      );
    } else if (this.isMediator) {
      api$ = this.apiService.getMediatorFromSubmission(
        this.token,
        submissionKey,
        page,
        perPage
      );
    } else {
      api$ = this.apiService.getFormSubmissions(
        this.token,
        submissionKey,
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

        if(this.isUser){
          console.log(res);

          this.userSubmissionCount = res.data.data.length;

        }

        this.extractSubmissionHeads(res);
        this.applySubmissionPage(parsed);
        this.submissionsLoading = false;
        this.cdr.detectChanges();
      },
      error: (err: unknown) => {
        console.error(err);
        this.submissions = [];
        this.formFieldColumns = [];
        this.refundFieldColumns = [];
        const error = err as { error?: { message?: string }; message?: string };
        this.submissionsError =
          error?.error?.message ||
          error?.message ||
          'Failed to load submissions.';
        this.submissionsLoading = false;
        this.cdr.detectChanges();
      },
    });
  }

  private applySubmissionPage(parsed: PaginatedPageMeta): void {
    const data = parsed.items;
    for (let i = 0; i < data.length; i++) {
      data[i].submission = this.parseSubmissionPayload(data[i].submission);
      data[i].refund_submission_text = this.parseSubmissionPayload(
        data[i].refund_submission_text
      );
    }

    this.submissions = data;
    this.submissionCurrentPage = parsed.currentPage;
    this.submissionLastPage = parsed.lastPage;
    this.submissionTotal = parsed.total;
    this.submissionPerPage = parsed.perPage;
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

  private extractProduct(res: any): any {
    if (res?.data?.data && !Array.isArray(res.data.data)) {
      return res.data.data;
    }
    if (res?.data && !Array.isArray(res.data)) {
      return res.data;
    }
    return null;
  }

  viewForm(p:any): void {
    if (!this.product?.form_id) return;
    this.router.navigate(['/builder', p.form_id]);
  }
  

  refundForm(p:any): void {
    if (!this.product?.refund_form_id) return;
    this.router.navigate(['/builder', p.refund_form_id]);
  }

  viewSubmissions(): void {
    const id = this.product?.promote_id ?? this.productId;
    this.router.navigate(['/submission', id]);
  }

  downloadSubmissionExcel(): void {
    if (!this.showExcelDownload) {
      return;
    }
    const id = this.productId;
    if (!this.token || !id || this.excelDownloading) {
      return;
    }

    this.excelDownloading = true;
    this.cdr.detectChanges();

    this.apiService.getProductSubmissionExcel(this.token, id).subscribe({
      next: async (response) => {
        try {
          const blob = response.body;
          if (!blob) {
            throw new Error('Empty download response.');
          }

          const contentType = (response.headers.get('content-type') || '').toLowerCase();
          let isJson =
            contentType.includes('application/json') ||
            contentType.includes('text/json');

          // Some APIs omit content-type; sniff JSON payloads.
          if (!isJson && (!contentType || contentType.includes('octet-stream'))) {
            const probe = await blob.slice(0, 1).text();
            isJson = probe.trim().startsWith('{');
          }

          if (isJson) {
            const res = JSON.parse(await blob.text());
            const path =
              res?.data?.path ??
              res?.data?.url ??
              res?.data?.file ??
              res?.path ??
              res?.url ??
              res?.file ??
              (typeof res?.data === 'string' ? res.data : null);

            if (!path) {
              throw new Error(res?.message || 'Excel download path not found.');
            }

            this.downloadFromResolvedPath(String(path));
            return;
          }

          const headerName = this.filenameFromContentDisposition(
            response.headers.get('content-disposition')
          );
          this.saveBlobToDisk(blob, headerName || `product_${id}_submissions.csv`);
          this.excelDownloading = false;
          this.cdr.detectChanges();
        } catch (err: any) {
          alert(err?.message || 'Failed to download Excel file.');
          this.excelDownloading = false;
          this.cdr.detectChanges();
        }
      },
      error: (err: any) => {
        alert(
          err?.error?.message ||
            err?.message ||
            'Failed to download Excel file.'
        );
        this.excelDownloading = false;
        this.cdr.detectChanges();
      },
    });
  }

  private downloadFromResolvedPath(path: string): void {
    const url = this.resolveDownloadUrl(path);
    const filename = url.split('/').pop()?.split('?')[0] || 'submissions.csv';

    // Fetch via same-origin proxy in dev (or absolute URL in prod) as blob,
    // then force a local file save — avoids CORS and new-tab opens.
    this.apiService.downloadFileAsBlob(url, null).subscribe({
      next: (fileBlob: Blob) => {
        this.saveBlobToDisk(fileBlob, filename);
        this.excelDownloading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        // Last resort without XHR: hidden iframe (no CORS, stays on page).
        this.saveViaHiddenIframe(this.resolvePublicAbsoluteUrl(path));
        this.excelDownloading = false;
        this.cdr.detectChanges();
      },
    });
  }

  private saveBlobToDisk(blob: Blob, filename: string): void {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
  }

  private saveViaHiddenIframe(url: string): void {
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.src = url;
    document.body.appendChild(iframe);
    window.setTimeout(() => {
      iframe.parentNode?.removeChild(iframe);
    }, 60_000);
  }

  private filenameFromContentDisposition(header: string | null): string | null {
    if (!header) {
      return null;
    }
    const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(header);
    if (utfMatch?.[1]) {
      return decodeURIComponent(utfMatch[1].trim().replace(/["']/g, ''));
    }
    const plainMatch = /filename="?([^"]+)"?/i.exec(header);
    return plainMatch?.[1]?.trim() || null;
  }

  /** Relative web path under public/, e.g. uploads/excels/file.csv */
  private extractPublicRelativePath(path: string): string {
    let normalized = path.replace(/\\/g, '/');

    // Strip absolute URL origin if API returns a full http(s) link.
    try {
      if (/^https?:\/\//i.test(normalized)) {
        const url = new URL(normalized);
        normalized = url.pathname;
      }
    } catch {
      // keep normalized as-is
    }

    const uploadsMatch = normalized.match(/(?:^|\/)(uploads\/.+)$/i);
    if (uploadsMatch?.[1]) {
      return uploadsMatch[1];
    }
    const publicMatch = normalized.match(/\/public\/(.+)$/i);
    if (publicMatch?.[1]) {
      return publicMatch[1];
    }
    return normalized.replace(/^\/+/, '');
  }

  private resolveDownloadUrl(path: string): string {
    const relative = this.extractPublicRelativePath(path);

    // Always use the Angular dev-server proxy in local/dev to avoid CORS.
    // Never call http://localhost/.../uploads directly from HttpClient.
    if (!environment.production) {
      return `/revo-public/${relative}`;
    }

    const apiBase = environment.apiBaseUrl.endsWith('/')
      ? environment.apiBaseUrl
      : `${environment.apiBaseUrl}/`;
    return `${apiBase}${relative}`;
  }

  private resolvePublicAbsoluteUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) {
      return path;
    }
    const relative = this.extractPublicRelativePath(path);
    const apiBase = environment.apiBaseUrl.endsWith('/')
      ? environment.apiBaseUrl
      : `${environment.apiBaseUrl}/`;
    return `${apiBase}${relative}`;
  }

  openForm(): void {
    if (this.isOrderLimitReached) {
      this.showCopyToast(
        'This product has reached its order limit. No more submissions are allowed.',
        false,
      );
      return;
    }
    const id = this.product?.promote_id ?? this.promoteId;
    if (id == null || id === '') {
      this.showCopyToast('Form link is not available yet.', false);
      return;
    }
    this.router.navigate(['/form', id]);
  }

  copyFormLink(): void {
    const id = this.product?.promote_id ?? this.promoteId;
    if (!id) {
      this.showCopyToast('Form link is not available yet.', false);
      return;
    }

    const link = `${environment.appUrl}/form/${id}`;
    navigator.clipboard
      .writeText(link)
      .then(() => {
        this.formLinkCopied = true;
        this.showCopyToast('Form link copied to clipboard', true);
      })
      .catch(() => {
        this.showCopyToast('Could not copy the form link. Please try again.', false);
      });
  }

  dismissCopyToast(): void {
    this.copyToastVisible = false;
    this.cdr.detectChanges();
  }

  private showCopyToast(message: string, success: boolean): void {
    this.copyToastMessage = message;
    this.copyToastSuccess = success;
    this.copyToastVisible = true;
    if (this.copyToastTimer) {
      clearTimeout(this.copyToastTimer);
    }
    this.copyToastTimer = setTimeout(() => {
      this.copyToastVisible = false;
      this.formLinkCopied = false;
      this.cdr.detectChanges();
    }, 2800);
    this.cdr.detectChanges();
  }

  promoteProduct(): void {
    if (this.isMediator) {
      this.promotedemoteMediatorProduct(1);
      return;
    }
    this.updateProductPromotionStatus(1);
  }

  demoteProduct(): void {
    if (this.isMediator) {
      this.promotedemoteMediatorProduct(2);
      return;
    }
    this.updateProductPromotionStatus(0);
  }

  private updateProductPromotionStatus(status: number): void {
    if (this.product?.form_status == 1) {
      const productId = this.product?.id ?? this.productId;
      if (!productId) {
        alert('Product not found.');
        return;
      }

      const payload: { id: any; status: number; less?: number } = {
        id: productId,
        status,
      };
      if (status === 1) {
        const less = promptPromoteLess(
          this.product?.promote_less ?? this.product?.less,
        );
        if (less === null) {
          return;
        }
        payload.less = less;
      }

      this.promotionUpdating = true;
      this.apiService.promotedemoteProduct(this.token, payload).subscribe({
        next: () => {
          this.loadProduct();
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          console.error(error);
          this.promotionUpdating = false;
          const err = error as {
            error?: { message?: string };
            message?: string;
          };
          alert(
            err?.error?.message ||
              err?.message ||
              'Failed to update promotion status.',
          );
          this.cdr.markForCheck();
        },
      });
      return;
    }

    alert('Please publish the form first');
  }

  private promotedemoteMediatorProduct(status: number): void {
    const productId = this.product?.id ?? this.productId;
    if (!productId) {
      alert('Product not found.');
      return;
    }

    if (status === 1) {
      this.promoteOverlayOpen = true;
      this.promoteOverlaySubmitting = false;
      this.cdr.markForCheck();
      return;
    }

    this.submitMediatorPromotion(status);
  }

  closePromoteOverlay(): void {
    if (this.promoteOverlaySubmitting) {
      return;
    }
    this.promoteOverlayOpen = false;
    this.cdr.markForCheck();
  }

  confirmMediatorPromote(result: PromoteOverlayResult): void {
    this.submitMediatorPromotion(1, result);
  }

  get promoteOverlayLess(): number | string | null {
    return (
      this.product?.mediator_less ??
      this.product?.promote_less ??
      this.product?.company_less ??
      this.product?.less ??
      null
    );
  }

  get promoteOverlaySheet(): string {
    return String(
      this.product?.mediator_googlesheet_url ??
        this.product?.promote_googlesheet_url ??
        this.product?.googlesheet_url ??
        '',
    );
  }

  get googleSheetUrl(): string {
    return this.promoteOverlaySheet.trim();
  }

  get hasGoogleSheet(): boolean {
    return this.googleSheetUrl !== '';
  }

  openSheetOverlay(): void {
    this.sheetInput = this.googleSheetUrl;
    this.sheetError = '';
    this.sheetOverlayOpen = true;
    this.sheetOverlaySubmitting = false;
    this.cdr.markForCheck();
  }

  closeSheetOverlay(): void {
    if (this.sheetOverlaySubmitting) {
      return;
    }
    this.sheetOverlayOpen = false;
    this.sheetError = '';
    this.cdr.markForCheck();
  }

  openConnectedSheet(event?: Event): void {
    event?.stopPropagation();
    const url = this.googleSheetUrl;
    if (!url || typeof window === 'undefined') {
      return;
    }
    window.open(url, '_blank', 'noopener');
  }

  saveGoogleSheet(): void {
    if (this.sheetOverlaySubmitting) {
      return;
    }
    const sheet = String(this.sheetInput ?? '').trim();
    if (sheet && !/^https?:\/\/.+/i.test(sheet)) {
      this.sheetError = 'Enter a valid Google Sheet URL, or leave it blank.';
      return;
    }

    const productId = this.product?.id ?? this.product?.product_id ?? this.productId;
    if (!productId || !this.token) {
      this.sheetError = 'Product not found.';
      return;
    }

    this.sheetError = '';
    this.sheetOverlaySubmitting = true;
    this.apiService
      .savePromoteGoogleSheet(this.token, {
        product_id: productId,
        googlesheet_url: sheet,
      })
      .subscribe({
        next: (res: any) => {
          const savedUrl = String(res?.data?.googlesheet_url ?? sheet).trim();
          if (this.product) {
            this.product.googlesheet_url = savedUrl;
            this.product.promote_googlesheet_url = savedUrl;
            if (this.isMediator) {
              this.product.mediator_googlesheet_url = savedUrl;
            }
          }
          this.sheetOverlaySubmitting = false;
          this.sheetOverlayOpen = false;
          this.loadProduct();
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          this.sheetOverlaySubmitting = false;
          const err = error as { error?: { message?: string }; message?: string };
          this.sheetError =
            err?.error?.message || err?.message || 'Failed to save Google Sheet.';
          this.cdr.markForCheck();
        },
      });
  }

  private submitMediatorPromotion(
    status: number,
    promoteFields?: PromoteOverlayResult,
  ): void {
    const productId = this.product?.id ?? this.productId;
    if (!productId) {
      alert('Product not found.');
      return;
    }

    const payload: {
      product_id: any;
      status: number;
      less?: number;
      googlesheet_url?: string;
    } = {
      product_id: productId,
      status,
    };
    if (status === 1) {
      if (!promoteFields) {
        return;
      }
      payload.less = promoteFields.less;
      if (promoteFields.googlesheet_url) {
        payload.googlesheet_url = promoteFields.googlesheet_url;
      }
    }

    this.promotionUpdating = true;
    this.promoteOverlaySubmitting = true;
    this.apiService.promotedemoteMediatorProduct(this.token, payload).subscribe({
      next: () => {
        this.promoteOverlayOpen = false;
        this.promoteOverlaySubmitting = false;
        this.loadProduct();
        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        console.error(error);
        this.promotionUpdating = false;
        this.promoteOverlaySubmitting = false;
        const err = error as {
          error?: { message?: string };
          message?: string;
        };
        alert(
          err?.error?.message ||
            err?.message ||
            'Failed to update promotion status.',
        );
        this.cdr.markForCheck();
      },
    });
  }
}
