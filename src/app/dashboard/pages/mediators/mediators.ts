import { Component , ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Apiservice } from '../../../../services/apiservice';
import { getTokenFromLocalStorage, STORAGE_KEYS, ENTITY_TYPE_IDS, ROUTES } from '../../../../constants';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-mediators',
  imports: [CommonModule, RouterLink],
  templateUrl: './mediators.html',
  styleUrl: './mediators.css',
})
export class Mediators {

  readonly imageBaseUrl = environment.imageBaseUrl;
  readonly mediatorsRoute = ROUTES.MEDIATORS;

  token: any;
  mediatorsList: any[] = [];
  loading = false;
  role: any;
  ENTITY_TYPE_IDS: any = ENTITY_TYPE_IDS;

  /** Company (non-admin) view: filter and search */
  mediatorFilter: 'all' | 'active' | 'requested' | 'rejected' = 'all';
  mediatorQuery = '';
  companyMediatorsList: any[] = [];
  requestedMediatorsList: any[] = [];
  rejectedMediatorsList: any[] = [];
  loadingCompanyMediators = false;
  private companyLoadsPending = 0;

  constructor(private apiService: Apiservice, private cdr: ChangeDetectorRef) {
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.role = localStorage.getItem(STORAGE_KEYS.CURRENT_ROLE);
    //console.log(tokenObj
    this.token = tokenObj?.token ?? null;
   
  }

  ngOnInit(): void {
    console.log(this.role+"="+ENTITY_TYPE_IDS.ADMIN);
    if (this.role == ENTITY_TYPE_IDS.ADMIN) {
      this.loadMediators();
    } else {
      this.loadCompanyMediatorTabs();
    }
  }

  setMediatorFilter(filter: 'all' | 'active' | 'requested' | 'rejected'): void {
    this.mediatorFilter = filter;
  }

  get portalLabel(): string {
    if (this.role == ENTITY_TYPE_IDS.COMPANY) {
      return 'Brand Center';
    }
    if (this.role == ENTITY_TYPE_IDS.MEDIATOR) {
      return 'Partner Hub';
    }
    if (this.role == ENTITY_TYPE_IDS.USER) {
      return 'Member Portal';
    }
    return 'workspace';
  }

  get visibleMediators(): any[] {
    const query = this.mediatorQuery.trim().toLowerCase();
    let rows = [
      ...this.tagMediators(this.companyMediatorsList, 'active'),
      ...this.tagMediators(this.requestedMediatorsList, 'requested'),
      ...this.tagMediators(this.rejectedMediatorsList, 'rejected'),
    ];
    if (this.mediatorFilter !== 'all') {
      rows = rows.filter((row) => row._status === this.mediatorFilter);
    }
    if (!query) {
      return rows;
    }
    return rows.filter((row) => {
      const name = this.mediatorName(row).toLowerCase();
      const subtitle = this.mediatorSubtitle(row).toLowerCase();
      return name.includes(query) || subtitle.includes(query);
    });
  }

  /** Load connected, requested, and rejected mediators for the company view */
  loadCompanyMediatorTabs(): void {
    if (!this.token) return;
    this.loadingCompanyMediators = true;
    this.companyLoadsPending = 3;
    this.companyMediatorsList = [];
    this.requestedMediatorsList = [];
    this.rejectedMediatorsList = [];
    this.getMediatorConnectedCompanies();
    this.getMediatorRequestedCompanies();
    this.getMediatorRejectedCompanies();
  }

  private finishCompanyLoad(): void {
    this.companyLoadsPending = Math.max(0, this.companyLoadsPending - 1);
    this.loadingCompanyMediators = this.companyLoadsPending > 0;
    this.cdr.detectChanges();
  }

  loadMediators(): void {
    if (!this.token) return;
    this.loading = true;
    this.apiService.getMediators(this.token, 1).subscribe({
      next: (res: any) => {
        this.mediatorsList = Array.isArray(res?.data?.data) ? res.data.data : (Array.isArray(res?.data) ? res.data : []);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  /** Profile/logo URL: use as-is if absolute, else prepend imageBaseUrl/mediators */
  getLogoUrl(logo: string | null | undefined): string | null {
    if (logo == null) return null;
    let path = String(logo).trim();
    if (!path || path === 'null' || path === 'undefined') return null;
    if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
      return path;
    }
    path = path.replace(/^\/+/, '');
    if (path.startsWith('uploads/')) {
      path = path.slice('uploads/'.length);
    }
    if (path.startsWith('mediators/')) {
      path = path.slice('mediators/'.length);
    }
    const base = this.imageBaseUrl.endsWith('/') ? this.imageBaseUrl : this.imageBaseUrl + '/';
    return `${base}mediators/${path}`;
  }

  onLogoError(event: Event): void {
    const img = event.target as HTMLImageElement | null;
    if (img) {
      img.style.display = 'none';
      const fallback = img.nextElementSibling as HTMLElement | null;
      if (fallback) {
        fallback.hidden = false;
      }
    }
  }


  getMediatorConnectedCompanies(): void {
    this.companyMediatorsList = [];
    this.apiService.getCompaniesConnectedMediator(this.token).subscribe(
      (res: any) => {
        console.log(res);
        
        this.companyMediatorsList = this.asList(res?.data);
        this.finishCompanyLoad();
      },
      (error: any) => {
        console.log(error);
        this.finishCompanyLoad();
      }
    );
  }
  getMediatorRequestedCompanies(): void {
    this.requestedMediatorsList = [];
    this.apiService.getCompaniesRequestedMediator(this.token).subscribe(
      (res: any) => {
        console.log(res);
        this.requestedMediatorsList = this.asList(res?.data);
        this.finishCompanyLoad();
      },
      (error: any) => {
        console.log(error);
        this.finishCompanyLoad();
      }
    );
  }

  getMediatorRejectedCompanies(): void {
    this.rejectedMediatorsList = [];
    this.apiService.getCompaniesRejectedMediator(this.token).subscribe(
      (res: any) => {
        console.log(res);
        this.rejectedMediatorsList = this.asList(res?.data);
        this.finishCompanyLoad();
      },
      (error: any) => {
        console.log(error);
        this.finishCompanyLoad();
      }
    );
  }


  mediatorDetailLink(row: any): string[] | null {
    const id = Number(row?.id ?? 0);
    if (!Number.isFinite(id) || id <= 0) {
      return null;
    }
    return ['/' + this.mediatorsRoute, String(id)];
  }

  mediatorDisplayName(row: any): string {
    return row?.name || row?.mediator_name || row?.user?.revo_user_name || '—';
  }

  mediatorName(row: any): string {
    return row?.user?.mediator_alias || row?.mediator_alias || row?.alias || '—';
  }

  mediatorSubtitle(row: any): string {
    const text = row?.mediator_description || row?.description;
    return text ? String(text) : 'No description';
  }

  mediatorInitials(row: any): string {
    const name = this.mediatorName(row).trim();
    if (!name || name === '—') {
      return '?';
    }
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  mediatorStatusLabel(status: string): string {
    if (status === 'active') {
      return 'Active';
    }
    if (status === 'requested') {
      return 'Requested';
    }
    return 'Rejected';
  }

  private tagMediators(list: any[] | null | undefined, status: 'active' | 'requested' | 'rejected'): any[] {
    return this.asList(list).map((row) => ({ ...row, _status: status }));
  }

  private asList(data: any): any[] {
    return Array.isArray(data) ? data : [];
  }

  rejectMediatorRequest(row: any): void {
    if (!this.token) return;
    const mediatorId =
      row?.mediator_id ??
      row?.revo_mediator_id ??
      row?.mediator?.id ??
      row?.id;
    if (mediatorId == null) {
      console.warn('rejectMediatorRequest: missing mediator id on row', row);
      return;
    }

    

    this.update(mediatorId, 2, 'Rejected');
  }

  /** Accept a pending mediator request (company approves connection). */
  acceptMediatorRequest(row: any): void {
    if (!this.token) return;
    const mediatorId =
      row?.mediator_id ??
      row?.revo_mediator_id ??
      row?.mediator?.id ??
      row?.id;
    if (mediatorId == null) {
      console.warn('acceptMediatorRequest: missing mediator id on row', row);
      return;
    }
    this.update(mediatorId, 1, 'Accepted');

  }

  update(mediatorId:any,status:any,note:any){
    const data = {
      status: status,
      mediator_id: mediatorId,
      note: note,
    }
    this.apiService.verifyMediator(this.token, data).subscribe({
      next: () => {
        this.getMediatorRequestedCompanies();
        this.getMediatorConnectedCompanies();
        this.getMediatorRejectedCompanies();
        this.cdr.detectChanges();
      },
      error: (err) => console.error(err),
    });
  }
}
