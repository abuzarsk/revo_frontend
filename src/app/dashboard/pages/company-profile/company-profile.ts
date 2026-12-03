import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  IMAGE_FOLDERS,
  STATUS_LABELS,
  STORAGE_KEYS,
} from '../../../../constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId, workspaceLabel } from '../member/member-role';

interface CompanyProfileData {
  id: string;
  alias: string;
  companyName: string;
  size: string;
  groupLink: string;
  slots: string;
  description: string;
  name: string;
  email: string;
  phone: string;
  logo: string;
  status: string;
  createdOn: string;
  updatedOn: string;
}

interface CompanyOption {
  id: string;
  label: string;
  raw: any;
}

@Component({
  selector: 'app-company-profile',
  imports: [CommonModule, FormsModule],
  templateUrl: './company-profile.html',
  styleUrls: ['../company-portal/company-portal.css', './company-profile.css'],
})
export class CompanyProfile implements OnInit {
  profile: CompanyProfileData = this.blank();
  companies: CompanyOption[] = [];
  selectedId = '';
  saved = '';
  message = '';
  error = '';
  loading = true;
  saving = false;
  isAdmin = false;
  logoPreview: string | null = null;
  private logoFile: File | null = null;
  private token = '';
  get lede(): string {
    return `Company Profile in ${workspaceLabel()}`;
  }

  constructor(
    private router: Router,
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const role = readRoleId();
    this.isAdmin = role === ENTITY_TYPE_IDS.ADMIN;
    if (role !== ENTITY_TYPE_IDS.COMPANY && role !== ENTITY_TYPE_IDS.ADMIN) {
      this.router.navigateByUrl('/');
      return;
    }
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token ?? '';
    const user = tokenObj?.user ?? {};
    if (this.isAdmin) {
      this.loadAdminCompanies();
      return;
    }
    this.applyRecord(this.fromUser(user));
    this.loadOwnCompany(user);
  }

  get dirty(): boolean {
    return this.logoFile != null || JSON.stringify(this.profile) !== this.saved;
  }

  get logoSrc(): string | null {
    if (this.logoPreview) {
      return this.logoPreview;
    }
    return this.logoUrl(this.profile.logo);
  }

  get logoFileName(): string {
    return this.logoFile?.name || '';
  }

  get initials(): string {
    const source = (this.profile.alias || this.profile.name || 'C').trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }

  selectCompany(id: string): void {
    const match = this.companies.find((company) => company.id === id);
    this.logoFile = null;
    this.logoPreview = null;
    this.message = '';
    this.error = '';
    if (!match) {
      this.profile = this.blank();
      this.saved = JSON.stringify(this.profile);
      return;
    }
    this.applyRecord(match.raw);
  }

  onLogo(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      this.error = 'Choose an image file for the logo.';
      this.message = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      this.error = 'Logo images must be smaller than 2 MB.';
      this.message = '';
      return;
    }
    this.logoFile = file;
    this.error = '';
    this.message = '';
    const reader = new FileReader();
    reader.onload = () => {
      this.logoPreview = typeof reader.result === 'string' ? reader.result : null;
      this.cdr.markForCheck();
    };
    reader.readAsDataURL(file);
  }

  clearLogo(): void {
    this.logoFile = null;
    this.logoPreview = null;
    this.message = '';
  }

  reset(): void {
    try {
      this.profile = JSON.parse(this.saved) as CompanyProfileData;
    } catch {
      this.profile = this.blank();
    }
    this.logoFile = null;
    this.logoPreview = null;
    this.error = '';
    this.message = '';
  }

  save(): void {
    const alias = this.profile.alias.trim();
    const name = this.profile.name.trim();
    if (!this.profile.id) {
      this.error = 'This company record has no id, so it cannot be updated.';
      this.message = '';
      return;
    }
    if (alias.length < 2 || name.length < 2) {
      this.error = 'Enter a company alias and contact name.';
      this.message = '';
      return;
    }
    if (this.profile.groupLink.trim() && !/^https?:\/\/.+/i.test(this.profile.groupLink.trim())) {
      this.error = 'Group link must start with http:// or https://.';
      this.message = '';
      return;
    }
    this.profile = {
      ...this.profile,
      alias,
      companyName: this.profile.companyName.trim(),
      name,
      size: this.profile.size.trim(),
      groupLink: this.profile.groupLink.trim(),
      slots: this.profile.slots.trim(),
      description: this.profile.description.trim(),
      email: this.profile.email.trim().toLowerCase(),
      phone: this.profile.phone.trim(),
    };
    const body = new FormData();
    body.append('alias', this.profile.alias);
    body.append('company_name', this.profile.companyName || this.profile.alias);
    body.append('size', this.profile.size);
    body.append('company_size', this.profile.size);
    body.append('group_link', this.profile.groupLink);
    body.append('slot_in_a_month', this.profile.slots);
    body.append('description', this.profile.description);
    body.append('name', this.profile.name);
    body.append('email', this.profile.email);
    body.append('phone', this.profile.phone);
    if (this.logoFile) {
      body.append('logo', this.logoFile, this.logoFile.name);
    }
    this.saving = true;
    this.error = '';
    this.message = '';
    this.api.updateCompany(this.token, this.profile.id, body).subscribe({
      next: (res: any) => {
        const updated = this.unwrapCompany(res);
        if (updated) {
          this.applyRecord({ ...this.currentRaw(), ...updated });
        } else {
          this.saved = JSON.stringify(this.profile);
        }
        this.logoFile = null;
        this.saving = false;
        this.message = 'Company profile saved.';
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.saving = false;
        this.error = err?.error?.message || 'Could not save the company profile.';
        this.cdr.markForCheck();
      },
    });
  }

  private loadAdminCompanies(): void {
    this.loading = true;
    this.api.getAllCompanies(this.token).subscribe({
      next: (res: any) => {
        const rows = Array.isArray(res?.data?.data) ? res.data.data : Array.isArray(res?.data) ? res.data : [];
        this.companies = rows
          .map((row: any) => {
            const id = this.companyId(row);
            return id ? { id, label: this.companyLabel(row), raw: row } : null;
          })
          .filter((row: CompanyOption | null): row is CompanyOption => row != null);
        this.loading = false;
        this.cdr.markForCheck();
        if (this.companies.length) {
          this.selectedId = this.companies[0].id;
          this.selectCompany(this.selectedId);
        } else {
          this.error = 'No companies were returned.';
        }
      },
      error: () => {
        this.loading = false;
        this.error = 'Could not load companies.';
        this.cdr.markForCheck();
      },
    });
  }

  private loadOwnCompany(user: any): void {
    if (!this.token) {
      this.loading = false;
      return;
    }
    this.api.getOwnCompany(this.token).subscribe({
      next: (res: any) => {
        const record = this.pickOwnCompany(res, user) ?? this.fromUser(user);
        this.applyRecord(record);
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.loading = false;
        this.cdr.markForCheck();
      },
    });
  }

  private pickOwnCompany(res: any, user: any): any | null {
    const data = res?.data?.data ?? res?.data ?? res;
    if (Array.isArray(data)) {
      const email = String(user?.email || user?.revo_user_email || '').toLowerCase();
      const id = user?.id ?? user?.user_id ?? user?.revo_user_id;
      return (
        data.find((row) => {
          const rowEmail = String(row?.user?.revo_user_email || row?.email || '').toLowerCase();
          const rowUser = row?.user_id ?? row?.user?.id ?? row?.revo_user_id;
          return (email && rowEmail === email) || (id != null && rowUser != null && String(rowUser) === String(id));
        }) ?? null
      );
    }
    return this.unwrapCompany(res);
  }

  private unwrapCompany(res: any): any | null {
    // /company/profile returns the row under data, with id aliased as `company` (a number).
    // Do not treat data.company as a nested company object.
    const candidates = [res?.data?.data, res?.data, res?.company, res];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        continue;
      }
      if (candidate.company && typeof candidate.company === 'object' && !Array.isArray(candidate.company)) {
        return { ...candidate, ...candidate.company };
      }
      const hasCompanyShape =
        candidate.alias != null ||
        candidate.company_name != null ||
        candidate.company_size != null ||
        candidate.group_link != null ||
        candidate.slot_in_a_month != null ||
        candidate.description != null ||
        candidate.logo != null ||
        candidate.company != null ||
        candidate.id != null;
      if (hasCompanyShape) {
        return candidate;
      }
    }
    return null;
  }

  private fromUser(user: any): any {
    const nested = user?.company && typeof user.company === 'object' ? user.company : {};
    return {
      ...user,
      ...nested,
      user,
    };
  }

  private currentRaw(): any {
    return this.companies.find((company) => company.id === this.profile.id)?.raw ?? {};
  }

  private applyRecord(raw: any): void {
    const user = raw?.user && typeof raw.user === 'object' ? raw.user : null;
    const status = Number(raw?.status);
    const companyName = String(
      raw?.company_name ||
        (raw?.name && (!user || raw.name !== user.revo_user_name) ? raw.name : '') ||
        '',
    );
    this.profile = {
      id: this.companyId(raw),
      alias: String(raw?.alias || raw?.company_alias || ''),
      companyName,
      size: String(raw?.company_size ?? raw?.size ?? ''),
      groupLink: String(raw?.group_link || raw?.company_group_link || ''),
      slots: raw?.slot_in_a_month != null && raw?.slot_in_a_month !== '' ? String(raw.slot_in_a_month) : '',
      description: String(raw?.description || ''),
      name: String(
        user?.revo_user_name ||
          user?.name ||
          raw?.revo_user_name ||
          raw?.contact_name ||
          '',
      ),
      email: String(user?.revo_user_email || user?.email || raw?.revo_user_email || raw?.email || ''),
      phone: String(
        user?.revo_user_phone || user?.phone || user?.mobile || raw?.revo_user_phone || raw?.phone || '',
      ),
      logo: String(raw?.logo || raw?.company_logo || ''),
      status: STATUS_LABELS[status] || (raw?.status != null && raw?.status !== '' ? String(raw.status) : ''),
      createdOn: String(raw?.created_on || ''),
      updatedOn: String(raw?.updated_on || ''),
    };
    this.selectedId = this.profile.id;
    this.saved = JSON.stringify(this.profile);
  }

  private companyId(raw: any): string {
    const id = raw?.company_id ?? raw?.id ?? (typeof raw?.company === 'number' || typeof raw?.company === 'string' ? raw.company : null);
    return id != null && id !== '' ? String(id) : '';
  }

  private companyLabel(raw: any): string {
    const alias = raw?.alias || raw?.company_alias || 'Company';
    const name = raw?.user?.revo_user_name || raw?.name || '';
    return name ? `${alias} · ${name}` : String(alias);
  }

  private logoUrl(logo: string): string | null {
    if (!logo || logo.startsWith('data:')) {
      return logo || null;
    }
    if (logo.startsWith('http://') || logo.startsWith('https://')) {
      return logo;
    }
    const base = environment.imageBaseUrl.endsWith('/') ? environment.imageBaseUrl : environment.imageBaseUrl + '/';
    return base + IMAGE_FOLDERS.COMPANY + '/' + (logo.startsWith('/') ? logo.slice(1) : logo);
  }

  private blank(): CompanyProfileData {
    return {
      id: '',
      alias: '',
      companyName: '',
      size: '',
      groupLink: '',
      slots: '',
      description: '',
      name: '',
      email: '',
      phone: '',
      logo: '',
      status: '',
      createdOn: '',
      updatedOn: '',
    };
  }
}
