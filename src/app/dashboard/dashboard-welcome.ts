import { afterNextRender, ChangeDetectorRef, Component, inject, OnDestroy, OnInit, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser, NgClass } from '@angular/common';
import { RouterLink } from '@angular/router';
import { getTokenFromLocalStorage, ROUTES, STORAGE_KEYS,ENTITY_TYPE_IDS } from '../../constants';
import { Apiservice } from '../../services/apiservice';

interface QuickAction {
  title: string;
  subtitle: string;
  icon: string;
  tone: 'blue' | 'purple' | 'green' | 'red';
  route?: string;
}

interface OrderStatusCard {
  key: string;
  label: string;
  count: number;
  icon: string;
  tone: 'blue' | 'purple' | 'green' | 'red' | 'gray';
  badge?: string;
  detail?: string;
}

type ActionTone = QuickAction['tone'];
type StatusTone = OrderStatusCard['tone'];

// "accepted_refunds": 1,
// "pending_refunds": 2,
// "rejected_refunds": 0

const DEFAULT_ORDER_STATUSES_FOR_COMPANIES: OrderStatusCard[] = [
  { key: 'products', label: 'Products', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'mediators_connected', label: 'Mediators Connected', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'users_connected', label: 'Users Connected', count: 0, icon: 'fa-reply', tone: 'purple', badge: 'POPUP' },
  { key: 'active_promoted_products', label: 'Promoted Products', count: 0, icon: 'fa-check-circle', tone: 'blue' },
  { key: 'demoted_products', label: 'Demoted Products', count: 0, icon: 'fa-times-circle', tone: 'red' },
  { key: 'mediator_promoted_products', label: 'Mediator Promoted Products', count: 0, icon: 'fa-refresh', tone: 'purple' },
  { key: 'mediator_demoted_products', label: 'Mediator Demoted Products', count: 0, icon: 'fa-money', tone: 'green' },
  { key: 'form_submissions', label: 'Form Submissions', count: 0, icon: 'fa-credit-card', tone: 'blue' },
  { key: 'refund_submissions', label: 'Refund Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'accepted_refunds', label: 'Accepted Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'pending_refunds', label: 'Pending Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'rejected_refunds', label: 'Rejected Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },

];

const DEFAULT_ORDER_STATUSES_FOR_MEDIATORS: OrderStatusCard[] = [
  { key: 'products', label: 'Products', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'users_connected', label: 'Users Connected', count: 0, icon: 'fa-reply', tone: 'purple', badge: 'POPUP' },
  { key: 'companies_connected', label: 'Companies Connected', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'active_promoted_products', label: 'Promoted Products', count: 0, icon: 'fa-check-circle', tone: 'blue' },
  { key: 'demoted_products', label: 'Demoted Products', count: 0, icon: 'fa-times-circle', tone: 'red' },
  { key: 'form_submissions', label: 'Form Submissions', count: 0, icon: 'fa-credit-card', tone: 'blue' },
  { key: 'refund_submissions', label: 'Refund Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'accepted_refunds', label: 'Accepted Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'pending_refunds', label: 'Pending Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'rejected_refunds', label: 'Rejected Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
];

const DEFAULT_ORDER_STATUS_FOR_USERS: OrderStatusCard[] = [
  { key: 'products', label: 'Products', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'companies_connected', label: 'Companies Connected', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'form_submissions', label: 'Form Submissions', count: 0, icon: 'fa-credit-card', tone: 'blue' },
  { key: 'refund_submissions', label: 'Refund Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'accepted_refunds', label: 'Accepted Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'pending_refunds', label: 'Pending Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
  { key: 'rejected_refunds', label: 'Rejected Submissions', count: 0, icon: 'fa-minus-circle', tone: 'gray' },
];

const DEFAULT_ORDER_STATUSES_FOR_ADMIN: OrderStatusCard[] = [
  { key: 'companies_total', label: 'Companies', count: 0, icon: 'fa-building', tone: 'blue' },
  { key: 'company_requests_pending', label: 'Pending Requests', count: 0, icon: 'fa-inbox', tone: 'purple' },
  { key: 'companies_verified', label: 'Verified Companies', count: 0, icon: 'fa-check-circle', tone: 'green' },
  { key: 'companies_paused', label: 'Paused Companies', count: 0, icon: 'fa-pause-circle', tone: 'gray' },
  { key: 'mediators_total', label: 'Mediators', count: 0, icon: 'fa-handshake-o', tone: 'blue' },
  { key: 'users_total', label: 'Users', count: 0, icon: 'fa-users', tone: 'purple' },
  { key: 'products', label: 'Products', count: 0, icon: 'fa-cube', tone: 'blue' },
  { key: 'active_promoted_products', label: 'Promoted Products', count: 0, icon: 'fa-check-circle', tone: 'green' },
  { key: 'demoted_products', label: 'Demoted Products', count: 0, icon: 'fa-times-circle', tone: 'red' },
  { key: 'form_submissions', label: 'Form Submissions', count: 0, icon: 'fa-file-text-o', tone: 'blue' },
  { key: 'refund_submissions', label: 'Refund Submissions', count: 0, icon: 'fa-undo', tone: 'gray' },
  { key: 'pending_refunds', label: 'Pending Refunds', count: 0, icon: 'fa-clock-o', tone: 'purple' },
  { key: 'accepted_refunds', label: 'Accepted Refunds', count: 0, icon: 'fa-check', tone: 'green' },
  { key: 'rejected_refunds', label: 'Rejected Refunds', count: 0, icon: 'fa-times-circle', tone: 'red' },
];

const STATUS_COUNT_ALIASES: Record<string, string[]> = {
  products: ['products', 'products_count', 'productsCount', '1'],
  order_filled: ['mediators_connected', 'order_form_filled', 'orders_filled', 'orderFilled', 'orderFormFilled', '1'],
  refund_filled: ['users_connected', 'refund_form_filled', 'refundFilled', 'refundFormFilled', '2'],
  approved: ['active_promoted_products', 'approved_count', 'approvedCount', '3'],
  rejected: ['demoted_products', 'rejected_count', 'rejectedCount', '4'],
  refill: ['mediator_promoted_products', 'refill_requested', 'refillRequested', '5'],
  paid: ['paid', 'mediator_demoted_products', 'paidCount', '6'],
  brand_paid: ['form_submissions', 'brandPaid', '7'],
  cancelled: ['refund_submissions', 'canceled', 'cancelled_count', 'cancelledCount', '8'],
  accepted_refunds: ['accepted_refunds', 'accepted_refunds_count', 'acceptedRefundsCount', '9'],
  pending_refunds: ['pending_refunds', 'pending_refunds_count', 'pendingRefundsCount', '10'],
  rejected_refunds: ['rejected_refunds', 'rejected_refunds_count', 'rejectedRefundsCount', '11'],
};

const COUNT_FIELD_NAMES = [
  'count',
  'total',
  'value',
  'qty',
  'quantity',
  'number',
  'num',
  'amount',
  'data',
  'counts',
  'status_count',
  'statusCount',
  'submission_count',
  'submissionCount',
  'submissions',
  'total_count',
  'totalCount',
  'record_count',
  'records',
  'cnt',
  'no',
  'box_count',
  'boxCount',
];

@Component({
  selector: 'app-dashboard-welcome',
  imports: [RouterLink, NgClass],
  templateUrl: './dashboard-welcome.html',
  styleUrl: './dashboard-welcome.css',
})
export class DashboardWelcome implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);

  userName = 'there';
  todayLabel = '';
  portalBadge = 'MEMBER PORTAL';
  welcomeMessage = 'Welcome back to your dashboard.';
  ordersCount = 0;
  earnedAmount = 0;
  selectedStatusKey: string | null = null;
  isLoading = true;
  token: any = null;
  dashboardData: any = null;
  totalProducts = 0;
  tokenObj: any;
  role: any;

  quickActions: QuickAction[] = [];
  orderStatuses: OrderStatusCard[] = [];

  private readonly statusDetails: Record<string, string> = {
    products: 'Products in this workspace',
    mediators_connected: 'Connected mediators',
    users_connected: 'Connected users',
    companies_connected: 'Companies with visible products',
    companies_total: 'All companies on the platform',
    companies_verified: 'Verified company accounts',
    companies_unverified: 'Unverified company accounts',
    companies_paused: 'Paused company accounts',
    companies_rejected: 'Rejected company accounts',
    company_requests_pending: 'Company role requests awaiting review',
    mediators_total: 'Mediator accounts',
    users_total: 'Member accounts',
    active_promoted_products: 'Currently promoted',
    demoted_products: 'Not currently promoted',
    mediator_promoted_products: 'Promoted by mediators',
    mediator_demoted_products: 'Demoted by mediators',
    form_submissions: 'Submitted product forms',
    refund_submissions: 'Refund forms submitted',
    accepted_refunds: 'Accepted refund forms',
    pending_refunds: 'Awaiting review',
    rejected_refunds: 'Rejected refund forms',
  };

  statusCaption(status: OrderStatusCard): string {
    return status.detail || this.statusDetails[status.key] || '';
  }

  private initialized = false;

  constructor(
    private apiService: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {
    afterNextRender(() => {
      this.initFromBrowser(true);
    });
  }

  ngOnInit(): void {
    this.tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    const storedRole = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
    this.role = Number(storedRole ?? this.tokenObj?.user?.default_role ?? NaN);
    if (Number.isNaN(this.role)) {
      this.role = null;
    }

    this.todayLabel = new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date());

    if (this.role === ENTITY_TYPE_IDS.COMPANY) {
      this.portalBadge = 'Brand Center overview';
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_COMPANIES;
    } else if (this.role === ENTITY_TYPE_IDS.ADMIN) {
      this.portalBadge = 'Enterprise overview';
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_ADMIN;
    } else if (this.role === ENTITY_TYPE_IDS.USER) {
      this.portalBadge = 'Member Portal overview';
      this.orderStatuses = DEFAULT_ORDER_STATUS_FOR_USERS;
    } else if (this.role === ENTITY_TYPE_IDS.MEDIATOR) {
      this.portalBadge = 'Partner Hub overview';
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_MEDIATORS;
    }
    if (isPlatformBrowser(this.platformId)) {
      this.initFromBrowser(true);
    }
  }

  ngOnDestroy(): void {}

  private initFromBrowser(loadDashboard = false): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const data: any = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = data?.token ?? null;
    this.tokenObj = data;

    const storedRole = getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE);
    const nextRole = Number(storedRole ?? data?.user?.default_role ?? NaN);
    if (!Number.isNaN(nextRole)) {
      this.role = nextRole;
      if (this.role === ENTITY_TYPE_IDS.ADMIN && !this.orderStatuses.length) {
        this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_ADMIN;
        this.portalBadge = 'Enterprise overview';
      }
    }

    const name = data?.user?.name?.trim() || data?.user?.email?.split('@')[0] || 'there';
    this.userName = name;

    if (loadDashboard && !this.initialized) {
      this.initialized = true;
      this.getDashboard();
    }
  }

  getDashboard(): void {
    if (!this.token) {
      this.isLoading = false;
      return;
    }

    this.isLoading = true;
    this.apiService.getDashboardData(this.token).subscribe({
      next: (res: any) => {
        console.log('Dashboard API response:', res);
        this.dashboardData = this.unwrapDashboardResponse(res);
        this.totalProducts = this.dashboardData.products;
        this.applyDashboardData(this.dashboardData);
        console.log('Mapped dashboard:', {
          ordersCount: this.ordersCount,
          earnedAmount: this.earnedAmount,
          quickActions: this.quickActions,
          orderStatuses: this.orderStatuses,
        });
        this.isLoading = false;
        this.refreshHomeCards();
        this.loadHomeFeed();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        console.error('Dashboard data error:', err);
        this.isLoading = false;
        this.refreshHomeCards();
        this.cdr.markForCheck();
      },
    });
  }

  protected toggleStatusFilter(key: string): void {
    this.selectedStatusKey = this.selectedStatusKey === key ? null : key;
  }

  protected get heroStats(): OrderStatusCard[] {
    return this.orderStatuses.slice(0, 2);
  }

  protected get pageWelcome(): string {
    if (this.welcomeMessage && this.welcomeMessage !== 'Welcome back to your dashboard.') {
      return this.welcomeMessage;
    }
    if (this.role === ENTITY_TYPE_IDS.COMPANY) {
      return 'Welcome to your brand center.';
    }
    if (this.role === ENTITY_TYPE_IDS.MEDIATOR) {
      return 'Welcome to your partner hub.';
    }
    if (this.role === ENTITY_TYPE_IDS.ADMIN) {
      return 'Welcome to enterprise control.';
    }
    return 'Welcome to your member portal.';
  }

  homeSubmissions: any[] = [];
  homeProducts: any[] = [];
  homeCompanyRequests: any[] = [];
  readonly homeMetricCards = signal<{ label: string; value: string; detail: string; icon: string; route: string; tone?: string }[]>([]);
  readonly adminTrend = signal<{ label: string; submissions: number; refunds: number; companies: number }[]>([]);
  readonly adminCompaniesByStatus = signal<{ key: string; label: string; count: number }[]>([]);
  readonly adminRefundMix = signal<{ key: string; label: string; count: number }[]>([]);
  readonly adminTopCompanies = signal<{ id: number; name: string; products: number; submissions: number; refunds: number }[]>([]);
  readonly adminAnalyticsLoading = signal(false);
  readonly adminTrendMetric = signal<'submissions' | 'refunds' | 'companies'>('submissions');
  readonly heroStatCards = signal<{ label: string; value: string }[]>([]);

  protected get isCompany(): boolean {
    return Number(this.role) === ENTITY_TYPE_IDS.COMPANY;
  }

  protected get isUser(): boolean {
    return Number(this.role) === ENTITY_TYPE_IDS.USER;
  }

  protected get isMediator(): boolean {
    return Number(this.role) === ENTITY_TYPE_IDS.MEDIATOR;
  }

  protected get isAdmin(): boolean {
    return Number(this.role) === ENTITY_TYPE_IDS.ADMIN;
  }

  protected get greeting(): string {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    const first = (this.userName || 'there').split(' ')[0];
    return `Good ${part}, ${first}`;
  }

  protected get heroLead(): string {
    if (this.isUser) {
      return 'Track your applications and find products with open sample slots.';
    }
    if (this.isMediator) {
      return 'Review product applications and keep your partner network moving.';
    }
    if (this.isAdmin) {
      return 'Review company requests, monitor platform accounts, and keep operations moving.';
    }
    return 'Monitor submissions by product, spot reviews that need attention, and keep your campaigns moving.';
  }

  protected get heroTitle(): string {
    if (this.isUser) {
      return this.greeting;
    }
    if (this.isMediator) {
      return 'Your partner activity, at a glance';
    }
    if (this.isAdmin) {
      return 'Platform control, at a glance';
    }
    return 'Your product performance, at a glance';
  }

  protected get activityCount(): number {
    return this.statusCount('form_submissions');
  }

  protected get homeMetrics(): { label: string; value: string; detail: string; icon: string; route: string; tone?: string }[] {
    if (this.isAdmin) {
      const paid = this.statusCount('accepted_refunds');
      const rejected = this.statusCount('rejected_refunds');
      const pending = this.statusCount('pending_refunds');
      const reviewed = paid + rejected;
      const rate = reviewed ? Math.round((paid / reviewed) * 100) : 0;
      return [
        {
          label: 'Companies',
          value: this.formatMetric(this.statusCount('companies_total')),
          detail: `${this.statusCount('companies_verified')} verified · ${this.statusCount('company_requests_pending')} pending`,
          icon: 'fa-building',
          route: '/companies',
        },
        {
          label: 'Network',
          value: this.formatMetric(this.statusCount('mediators_total')),
          detail: `${this.statusCount('users_total')} members · ${this.statusCount('mediators_total')} mediators`,
          icon: 'fa-handshake-o',
          route: '/mediators',
        },
        {
          label: 'Products',
          value: this.formatMetric(this.statusCount('products')),
          detail: `${this.statusCount('active_promoted_products')} promoted · ${this.statusCount('demoted_products')} demoted`,
          icon: 'fa-cube',
          route: '/companies',
        },
        {
          label: 'Submissions',
          value: this.formatMetric(this.statusCount('form_submissions')),
          detail: `${this.statusCount('refund_submissions')} refunds · ${rate}% approval`,
          icon: 'fa-file-text-o',
          route: '/analytics-reports',
        },
        {
          label: 'Pending refunds',
          value: this.formatMetric(pending),
          detail: 'Awaiting a refund decision',
          icon: 'fa-clock-o',
          route: '/analytics-reports',
          tone: 'warning',
        },
        {
          label: 'Accepted refunds',
          value: this.formatMetric(paid),
          detail: reviewed ? `${rate}% of reviewed refunds` : 'No reviewed refunds yet',
          icon: 'fa-check-circle',
          route: '/analytics-reports',
          tone: 'success',
        },
        {
          label: 'Rejected refunds',
          value: this.formatMetric(rejected),
          detail: reviewed ? `${100 - rate}% of reviewed refunds` : 'No reviewed refunds yet',
          icon: 'fa-times-circle',
          route: '/analytics-reports',
          tone: 'danger',
        },
        {
          label: 'Users',
          value: this.formatMetric(this.statusCount('users_total')),
          detail: 'Member accounts on the platform',
          icon: 'fa-users',
          route: '/users',
        },
      ];
    }

    if (this.isUser) {
      const needs = this.statusCount('pending_refunds') + this.statusCount('rejected_refunds');
      return [
        {
          label: 'Available products',
          value: String(this.statusCount('products') || this.totalProducts),
          detail: 'Products you can open',
          icon: 'fa-cube',
          route: '/products',
        },
        {
          label: 'My submissions',
          value: String(this.statusCount('form_submissions')),
          detail: `${this.statusCount('refund_submissions')} refund forms`,
          icon: 'fa-clipboard',
          route: '/my-submissions',
        },
        {
          label: 'Needs attention',
          value: String(needs),
          detail: 'Pending or rejected refunds',
          icon: 'fa-check',
          route: '/my-submissions',
        },
        {
          label: 'Refunds paid',
          value: String(this.statusCount('accepted_refunds')),
          detail: 'Accepted refund submissions',
          icon: 'fa-credit-card',
          route: '/my-submissions',
        },
      ];
    }

    const paid = this.statusCount('accepted_refunds');
    const rejected = this.statusCount('rejected_refunds');
    const reviewed = paid + rejected;
    const rate = reviewed ? Math.round((paid / reviewed) * 100) : 0;

    if (this.isCompany) {
      return [
        {
          label: 'Active products',
          value: String(this.statusCount('active_promoted_products')),
          detail: `${this.statusCount('products')} total listings`,
          icon: 'fa-cube',
          route: '/products',
        },
        {
          label: 'Awaiting review',
          value: String(this.statusCount('pending_refunds')),
          detail: 'Refunds waiting for a decision',
          icon: 'fa-clipboard',
          route: '/submissions',
        },
        {
          label: 'Accepted refunds',
          value: String(paid),
          detail: reviewed ? `${rate}% of reviewed refunds` : 'No reviewed refunds yet',
          icon: 'fa-check-circle',
          route: '/submissions',
          tone: 'success',
        },
        {
          label: 'Rejected refunds',
          value: String(rejected),
          detail: reviewed ? `${100 - rate}% of reviewed refunds` : 'No reviewed refunds yet',
          icon: 'fa-times-circle',
          route: '/submissions',
          tone: 'danger',
        },
      ];
    }

    return [
      {
        label: 'Active products',
        value: String(this.statusCount('active_promoted_products')),
        detail: `${this.statusCount('products')} total listings`,
        icon: 'fa-cube',
        route: '/products',
      },
      {
        label: 'Awaiting review',
        value: String(this.statusCount('pending_refunds')),
        detail: 'Refunds waiting for a decision',
        icon: 'fa-clipboard',
        route: '/submissions',
      },
      {
        label: 'Approval rate',
        value: `${rate}%`,
        detail: `${paid} paid`,
        icon: 'fa-line-chart',
        route: '/analytics',
      },
      {
        label: 'Refunds issued',
        value: String(this.statusCount('refund_submissions')),
        detail: `${paid} marked paid`,
        icon: 'fa-undo',
        route: '/submissions',
      },
    ];
  }

  protected get pipeline(): { key: string; label: string; count: number }[] {
    const keys = [
      { key: 'submitted', label: 'Submitted' },
      { key: 'under_review', label: 'Under review' },
      { key: 'approved', label: 'Approved' },
      { key: 'paid', label: 'Refund paid' },
      { key: 'rejected', label: 'Rejected' },
    ];
    return keys
      .map((item) => ({
        ...item,
        count: this.homeSubmissions.filter((row) => row.status === item.key).length,
      }))
      .filter((item) => item.count > 0);
  }

  protected get pipelineTotal(): number {
    return this.pipeline.reduce((sum, item) => sum + item.count, 0);
  }

  protected get awaitingReview(): number {
    return this.homeSubmissions.filter(
      (row) => row.status === 'submitted' || row.status === 'under_review',
    ).length;
  }

  protected get activityBuckets(): { label: string; count: number }[] {
    const today = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const end = new Date(today);
      end.setHours(23, 59, 59, 999);
      end.setDate(today.getDate() - (5 - index) * 7);
      const start = new Date(end);
      start.setDate(end.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      const count = this.homeSubmissions.filter((row) => {
        const date = new Date(String(row.created_on || row.updated_on || '').replace(' ', 'T'));
        return !Number.isNaN(date.getTime()) && date >= start && date <= end;
      }).length;
      return {
        label: start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        count,
      };
    });
  }

  protected get quickLinks(): { label: string; route: string }[] {
    if (this.isAdmin) {
      return [
        { label: 'Companies', route: '/companies' },
        { label: 'Company Profile', route: '/company-profile' },
        { label: 'Analytics', route: '/analytics-reports' },
        { label: 'Mediators', route: '/mediators' },
        { label: 'Users', route: '/users' },
      ];
    }
    if (this.isUser) {
      return [
        { label: 'Products', route: '/products' },
        { label: 'Companies', route: '/usercompanies' },
        { label: 'Order history', route: '/order-history' },
        { label: 'Bank & UPI', route: '/bank-upi' },
      ];
    }
    if (this.isMediator) {
      return [
        { label: 'Companies', route: '/companies' },
        { label: 'Products', route: '/products' },
        { label: 'Analytics', route: '/partner-analytics' },
      ];
    }
    return [
      { label: 'Products', route: '/products' },
      { label: 'Submissions', route: '/submissions' },
      { label: 'Refunds', route: '/refunds' },
      { label: 'Campaigns', route: '/campaigns' },
      { label: 'Analytics', route: '/analytics' },
    ];
  }

  protected requestCompanyName(row: any): string {
    const company = row?.company;
    const record = Array.isArray(company) ? company[0] : company;
    return String(record?.name || record?.alias || record?.company_name || 'Company');
  }

  protected requestUserName(row: any): string {
    return String(row?.user?.revo_user_name || row?.user?.revo_user_email || '—');
  }

  protected statusCount(key: string): number {
    return this.orderStatuses.find((status) => status.key === key)?.count ?? 0;
  }

  protected barHeight(count: number): number {
    const max = Math.max(1, ...this.activityBuckets.map((bucket) => bucket.count));
    return Math.max(count > 0 ? 8 : 0, (count / max) * 100);
  }

  protected share(count: number): number {
    return this.pipelineTotal ? (count / this.pipelineTotal) * 100 : 0;
  }

  protected statusLabel(status: string): string {
    const labels: Record<string, string> = {
      submitted: 'Submitted',
      under_review: 'Under review',
      approved: 'Approved',
      paid: 'Refund paid',
      rejected: 'Rejected',
    };
    return labels[status] || status;
  }

  protected formatWhen(value: string): string {
    if (!value) {
      return '—';
    }
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  protected slotsLeft(product: any): number {
    return Math.max(0, Number(product.order_limit || 0) - Number(product.submission_count || 0));
  }

  protected formatMetric(value: number): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  protected setAdminTrendMetric(metric: 'submissions' | 'refunds' | 'companies'): void {
    this.adminTrendMetric.set(metric);
  }

  protected adminTrendValue(row: { submissions: number; refunds: number; companies: number }): number {
    return Number(row[this.adminTrendMetric()] ?? 0);
  }

  protected get adminTrendTotal(): number {
    return this.adminTrend().reduce((sum, row) => sum + this.adminTrendValue(row), 0);
  }

  protected adminBarHeight(value: number): number {
    const max = Math.max(1, ...this.adminTrend().map((row) => this.adminTrendValue(row)));
    return Math.max(value > 0 ? 8 : 4, (value / max) * 100);
  }

  protected adminMixShare(count: number, rows: { count: number }[]): number {
    const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
    return total ? (count / total) * 100 : 0;
  }

  protected adminMixTotal(rows: { count: number }[]): number {
    return rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
  }

  private refreshHomeCards(): void {
    this.homeMetricCards.set(this.homeMetrics);
    if (this.isAdmin) {
      this.heroStatCards.set([
        { label: 'Companies', value: this.formatMetric(this.statusCount('companies_total')) },
        { label: 'Submissions', value: this.formatMetric(this.statusCount('form_submissions')) },
        { label: 'Pending requests', value: this.formatMetric(this.statusCount('company_requests_pending')) },
      ]);
      return;
    }
    if (this.isCompany) {
      this.heroStatCards.set([
        {
          label: 'Accepted refunds',
          value: String(this.statusCount('accepted_refunds')),
        },
        {
          label: 'Rejected refunds',
          value: String(this.statusCount('rejected_refunds')),
        },
      ]);
      return;
    }
    this.heroStatCards.set([
      { label: 'My activity', value: String(this.activityCount) },
    ]);
  }

  private loadHomeFeed(): void {
    if (!this.token) {
      return;
    }
    if (this.isAdmin) {
      this.apiService.getCompanyRequests(this.token, 1).subscribe({
        next: (res: any) => {
          const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
          this.homeCompanyRequests = rows
            .filter((row: any) => Number(row?.status ?? 0) === 0)
            .slice(0, 8);
          this.cdr.markForCheck();
        },
        error: () => {
          this.homeCompanyRequests = [];
          this.cdr.markForCheck();
        },
      });
      this.adminAnalyticsLoading.set(true);
      this.apiService.getAdminAnalytics(this.token, '90').subscribe({
        next: (res: any) => {
          const payload = res?.data ?? {};
          this.adminTrend.set(Array.isArray(payload.trend) ? payload.trend : []);
          this.adminCompaniesByStatus.set(
            Array.isArray(payload.companies_by_status) ? payload.companies_by_status : [],
          );
          this.adminRefundMix.set(Array.isArray(payload.refund_mix) ? payload.refund_mix : []);
          this.adminTopCompanies.set(Array.isArray(payload.top_companies) ? payload.top_companies : []);
          this.adminAnalyticsLoading.set(false);
          this.cdr.markForCheck();
        },
        error: () => {
          this.adminTrend.set([]);
          this.adminCompaniesByStatus.set([]);
          this.adminRefundMix.set([]);
          this.adminTopCompanies.set([]);
          this.adminAnalyticsLoading.set(false);
          this.cdr.markForCheck();
        },
      });
      return;
    }
    if (this.isCompany) {
      this.apiService.getCompanySubmissions(this.token, 1, 100).subscribe({
        next: (res: any) => {
          this.homeSubmissions = Array.isArray(res?.data?.data) ? res.data.data : [];
          this.cdr.markForCheck();
        },
      });
      this.apiService.getProductsByCompany(this.token, 1, undefined, 8).subscribe({
        next: (res: any) => {
          this.homeProducts = Array.isArray(res?.data?.data) ? res.data.data : [];
          this.cdr.markForCheck();
        },
      });
      return;
    }
    if (this.isUser) {
      this.apiService.getUserProducts(this.token, 1, undefined, 8).subscribe({
        next: (res: any) => {
          this.homeProducts = Array.isArray(res?.data?.data) ? res.data.data : [];
          this.cdr.markForCheck();
        },
      });
    }
  }

  private unwrapDashboardResponse(res: any): any {
    if (!res) {
      return null;
    }

    let payload = res;
    for (let depth = 0; depth < 3; depth++) {
      if (payload?.data != null && typeof payload.data === 'object') {
        payload = payload.data;
        continue;
      }
      if (payload?.result != null && typeof payload.result === 'object') {
        payload = payload.result;
        continue;
      }
      if (payload?.dashboard != null && typeof payload.dashboard === 'object') {
        payload = payload.dashboard;
        continue;
      }
      break;
    }

    if (Array.isArray(payload) && payload.length > 0) {
      return { statuses: payload };
    }

    return payload;
  }

  private applyDashboardData(data: any): void {
    if (!data || typeof data !== 'object') {
      return;
    }

    const name = data.user?.name?.trim() || data.user?.email?.split('@')[0] || data.name;
    if (name) {
      this.userName = name;
    }

    this.portalBadge =
      data.portal_badge ??
      data.portalBadge ??
      data.portal ??
      data.badge ??
      this.portalBadge;

    this.welcomeMessage =
      data.welcome_message ??
      data.welcomeMessage ??
      data.message ??
      data.subtitle ??
      this.welcomeMessage;

    this.applyHeroStats(data);
    this.applyBoxes(data);
    this.applyQuickActions(data);
    this.applyOrderStatuses(data);
  }

  private applyBoxes(data: any): void {
    const boxes = data.boxes ?? data.tiles ?? data.cards;
    if (!Array.isArray(boxes) || !boxes.length) {
      return;
    }

    const statusBoxes: any[] = [];
    const quickBoxes: any[] = [];

    for (const box of boxes) {
      const type = String(box.type ?? box.box_type ?? box.category ?? '').toLowerCase();
      const label = String(box.label ?? box.title ?? box.name ?? box.status_name ?? '').toLowerCase();

      if (
        type.includes('status') ||
        box.status_key ||
        box.status_id != null ||
        (box.status != null && typeof box.status !== 'string') ||
        label.includes('order form') ||
        label.includes('refund form') ||
        label.includes('approved') ||
        label.includes('rejected') ||
        label.includes('refill') ||
        label.includes('brand paid') ||
        label.includes('cancelled') ||
        label.includes('canceled') ||
        (label.includes('paid') && !label.includes('payment'))
      ) {
        statusBoxes.push(box);
        continue;
      }

      if (type.includes('quick') || type.includes('action') || box.route || box.path || box.link || box.url) {
        quickBoxes.push(box);
        continue;
      }

      if (this.extractCount(box) > 0 && label) {
        statusBoxes.push(box);
        continue;
      }

      quickBoxes.push(box);
    }

    if (statusBoxes.length) {
      data._statusBoxes = statusBoxes;
    }
    if (quickBoxes.length) {
      data._quickBoxes = quickBoxes;
    }
  }

  private applyHeroStats(data: any): void {
    const stats = data.stats ?? data.summary ?? data.counts ?? data;

    this.ordersCount = this.readNumber(
      stats.orders,
      stats.orders_count,
      stats.ordersCount,
      stats.order_count,
      stats.orderCount,
      stats.order_filled,
      stats.order_form_filled,
      data.orders,
      data.orders_count,
      data.order_count,
    );

    this.earnedAmount = this.readNumber(
      stats.earned,
      stats.earned_amount,
      stats.earnedAmount,
      stats.total_earned,
      stats.totalEarned,
      stats.income,
      stats.total_income,
      stats.earnings,
      stats.earning,
      stats.wallet,
      stats.balance,
      stats.total_paid,
      data.earned,
      data.earned_amount,
      data.total_earned,
      data.income,
    );
  }

  private applyQuickActions(data: any): void {
    const quickActions =
      data._quickBoxes ??
      data.quick_actions ??
      data.quickActions ??
      data.actions ??
      data.shortcuts;

    if (Array.isArray(quickActions) && quickActions.length > 0) {
      this.quickActions = quickActions.map((action: any) => {
        const count = this.extractCount(action);
        const baseTitle = String(action.title ?? action.label ?? action.name ?? action.heading ?? '');
        const title = count > 0 && !/^\d+/.test(baseTitle) ? `${count} ${baseTitle}` : baseTitle;

        return {
          title,
          subtitle: String(action.subtitle ?? action.description ?? action.sub_title ?? action.subheading ?? ''),
          icon: action.icon ?? 'fa-circle-o',
          tone: this.toActionTone(action.tone ?? action.color),
          route: action.route ?? action.path ?? action.link ?? action.url,
        };
      });
      return;
    }

    const deals = this.readNumber(data.deals, data.deal_count, data.deals_count);
    const coins = this.readNumber(data.coins, data.coin_count, data.coins_count);

    if (deals > 0 || coins > 0 || data.new_order != null) {
      this.quickActions = [
        {
          title: 'New order',
          subtitle: 'Submit order form',
          icon: 'fa-plus',
          tone: 'blue',
          route: `/${ROUTES.PRODUCTS}`,
        },
        {
          title: `${deals} deals`,
          subtitle: 'Active deals',
          icon: 'fa-ticket',
          tone: 'purple',
          route: `/${ROUTES.PRODUCTS}`,
        },
        {
          title: `${coins} coins`,
          subtitle: 'Rewards',
          icon: 'fa-circle-o',
          tone: 'green',
        },
        {
          title: 'Support',
          subtitle: 'My queries',
          icon: 'fa-life-ring',
          tone: 'red',
        },
      ];
    }
  }

  private applyOrderStatuses(data: any): void {
    const statuses =
      data._statusBoxes ??
      data.order_statuses ??
      data.orderStatuses ??
      data.order_status ??
      data.statuses ??
      data.status_boxes ??
      data.statusBoxes ??
      data.status_box ??
      data.submission_statuses ??
      data.submissionStatuses;

    if (Array.isArray(statuses) && statuses.length > 0) {
      this.orderStatuses = statuses.map((status: any, index: number) => ({
        key: this.resolveStatusKey(status, index),
        label: status.label ?? status.name ?? status.title ?? status.status_name ?? status.status_label ?? '',
        count: this.extractCount(status),
        icon: status.icon ?? 'fa-circle-o',
        tone: this.toStatusTone(status.tone ?? status.color),
        badge: status.badge,
      }));
      this.syncHeroStatsFromStatuses();
      return;
    }

    if (statuses && typeof statuses === 'object') {
      this.mapOrderStatusesFromSource(statuses);
      this.syncHeroStatsFromStatuses();
      return;
    }

    const statusCounts = data.status_counts ?? data.statusCounts ?? data.counts ?? data;
    this.mapOrderStatusesFromSource(statusCounts);
    this.syncHeroStatsFromStatuses();
  }

  private mapOrderStatusesFromSource(source: any): void {
    const role = Number(this.role);
    if (role === ENTITY_TYPE_IDS.COMPANY) {
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_COMPANIES.map((status) => ({
        ...status,
        count: this.readStatusCount(source, status.key),
      }));
      return;
    }
    if (role === ENTITY_TYPE_IDS.USER) {
      this.orderStatuses = DEFAULT_ORDER_STATUS_FOR_USERS.map((status) => ({
        ...status,
        count: this.readStatusCount(source, status.key),
      }));
      return;
    }
    if (role === ENTITY_TYPE_IDS.MEDIATOR) {
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_MEDIATORS.map((status) => ({
        ...status,
        count: this.readStatusCount(source, status.key),
      }));
      return;
    }
    if (role === ENTITY_TYPE_IDS.ADMIN) {
      this.orderStatuses = DEFAULT_ORDER_STATUSES_FOR_ADMIN.map((status) => ({
        ...status,
        count: this.readStatusCount(source, status.key),
      }));
    }
  }

  private syncHeroStatsFromStatuses(): void {
    if (this.ordersCount === 0) {
      const orderStatus = this.orderStatuses.find((status) => status.key === 'order_filled');
      if (orderStatus) {
        this.ordersCount = orderStatus.count;
      }
    }
  }

  private resolveStatusKey(status: any, index: number): string {
    const rawKey =
      status.key ??
      status.status_key ??
      status.slug ??
      status.status ??
      status.status_id ??
      status.id ??
      index;

    const key = String(rawKey).toLowerCase();
    if (STATUS_COUNT_ALIASES[key]) {
      return key;
    }

    const label = String(status.label ?? status.name ?? status.title ?? status.status_name ?? '').toLowerCase();
    if (label.includes('order') && label.includes('fill')) return 'order_filled';
    if (label.includes('refund') && label.includes('fill')) return 'refund_filled';
    if (label.includes('approved')) return 'approved';
    if (label.includes('rejected')) return 'rejected';
    if (label.includes('refill')) return 'refill';
    if (label.includes('brand') && label.includes('paid')) return 'brand_paid';
    if (label.includes('paid')) return 'paid';
    if (label.includes('cancel')) return 'cancelled';

    return key;
  }

  private extractCount(item: any): number {
    if (item == null) {
      return 0;
    }

    if (typeof item === 'number' || typeof item === 'string') {
      return this.readNumber(item);
    }

    const direct = this.readNumber(...COUNT_FIELD_NAMES.map((field) => item[field]));
    if (item.count === 0 || item.total === 0 || item.value === 0 || item.data === 0) {
      return 0;
    }
    if (direct > 0) {
      return direct;
    }

    for (const [field, value] of Object.entries(item)) {
      if (/id$|_id$|key$|slug$|icon$|tone$|color$|route$|path$|label$|name$|title$|badge$/i.test(field)) {
        continue;
      }
      const parsed = this.readNumber(value);
      if (parsed > 0) {
        return parsed;
      }
    }

    const title = item.title ?? item.label ?? item.name ?? item.status_name;
    if (typeof title === 'string') {
      const match = title.match(/^(\d+(?:\.\d+)?)/);
      if (match) {
        return Number(match[1]) || 0;
      }
    }

    return 0;
  }

  private readStatusCount(source: any, key: string): number {
    if (!source || typeof source !== 'object') {
      return 0;
    }

    const aliases = STATUS_COUNT_ALIASES[key] ?? [key];
    for (const alias of aliases) {
      const value = source[alias];
      if (value != null && value !== '') {
        return this.extractCount(value);
      }
    }

    return 0;
  }

  private readNumber(...values: unknown[]): number {
    for (const value of values) {
      if (value != null && value !== '') {
        if (typeof value === 'object') {
          const nested = this.extractCount(value);
          if (nested > 0 || (value as any).count === 0 || (value as any).total === 0) {
            return nested;
          }
          continue;
        }
        const parsed = Number(value);
        if (!Number.isNaN(parsed)) {
          return parsed;
        }
      }
    }
    return 0;
  }

  private toActionTone(value: unknown): ActionTone {
    if (value === 'purple' || value === 'green' || value === 'red') {
      return value;
    }
    return 'blue';
  }

  private toStatusTone(value: unknown): StatusTone {
    if (value === 'purple' || value === 'green' || value === 'red' || value === 'gray') {
      return value;
    }
    return 'blue';
  }
}
