import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Apiservice } from '../../../../services/apiservice';
import { getTokenFromLocalStorage, STORAGE_KEYS } from '../../../../constants';

interface BankRow {
  id?: number | string;
  revo_bank_holder_name?: string;
  revo_user_bank_name?: string;
  revo_back_account_no?: string;
  revo_bank_ifsc?: string;
  revo_user_upi?: string;
  revo_upi_display_name?: string;
  is_primary?: number | string | boolean;
}

@Component({
  selector: 'app-bank-upi',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './bank-upi.html',
  styleUrl: './bank-upi.css',
})
export class BankUpi implements OnInit {
  token: any = null;
  loading = false;
  saving = false;
  settingPrimaryId: string | number | null = null;
  loadError = '';
  saveMessage = '';
  saveError = '';
  payoutMethod: 'upi' | 'bank' = 'upi';
  rows: BankRow[] = [];

  bankForm: FormGroup;
  upiForm: FormGroup;

  constructor(
    private fb: FormBuilder,
    private apiService: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {
    this.bankForm = this.fb.group({
      revo_bank_holder_name: ['', Validators.required],
      revo_user_bank_name: ['', Validators.required],
      revo_back_account_no: ['', [Validators.required, Validators.pattern(/^\d{9,18}$/)]],
      revo_bank_ifsc: ['', Validators.required],
    });

    this.upiForm = this.fb.group({
      revo_user_upi: [
        '',
        [Validators.required, Validators.pattern(/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z]{2,}$/)],
      ],
      revo_upi_display_name: [''],
    });
  }

  ngOnInit(): void {
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token ?? null;
    this.loadBankUpi();
  }

  loadBankUpi(): void {
    if (!this.token) {
      this.loadError = 'Please log in to manage bank and UPI details.';
      this.cdr.detectChanges();
      return;
    }

    this.loading = true;
    this.loadError = '';
    this.apiService.getBankUpi(this.token).subscribe({
      next: (res: any) => {
        this.rows = this.normalizeRows(res?.data ?? res);
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        if (err?.status !== 404) {
          this.loadError = err?.error?.message ?? 'Failed to load bank and UPI details.';
        }
        this.rows = [];
        this.loading = false;
        this.cdr.detectChanges();
      },
    });
  }

  setPayoutMethod(value: string): void {
    this.payoutMethod = value === 'bank' ? 'bank' : 'upi';
    this.saveMessage = '';
    this.saveError = '';
  }

  addPayoutMethod(): void {
    if (this.payoutMethod === 'bank') {
      this.saveBankDetails();
      return;
    }
    this.saveUpiDetails();
  }

  saveBankDetails(): void {
    if (this.bankForm.invalid) {
      this.bankForm.markAllAsTouched();
      this.cdr.detectChanges();
      return;
    }

    const raw = this.bankForm.getRawValue();
    const payload = {
      revo_bank_holder_name: String(raw.revo_bank_holder_name || '').trim(),
      revo_user_bank_name: String(raw.revo_user_bank_name || '').trim(),
      revo_back_account_no: String(raw.revo_back_account_no || '').replace(/\D/g, ''),
      revo_bank_ifsc: String(raw.revo_bank_ifsc || '').trim().toUpperCase(),
      revo_user_upi: '',
      revo_upi_display_name: '',
    };

    this.createMethod(payload, 'bank');
  }

  saveUpiDetails(): void {
    if (this.upiForm.invalid) {
      this.upiForm.markAllAsTouched();
      this.cdr.detectChanges();
      return;
    }

    const raw = this.upiForm.getRawValue();
    const payload = {
      revo_user_upi: String(raw.revo_user_upi || '').trim(),
      revo_upi_display_name: String(raw.revo_upi_display_name || '').trim(),
      revo_bank_holder_name: '',
      revo_user_bank_name: '',
      revo_back_account_no: '',
      revo_bank_ifsc: '',
    };

    this.createMethod(payload, 'upi');
  }

  get savedMethods(): Array<{
    id: string | number | null;
    kind: 'bank' | 'upi';
    title: string;
    subtitle: string;
    primary: boolean;
  }> {
    return this.rows
      .map((row) => {
        const isPrimary = Number(row.is_primary) === 1;
        const account = String(row.revo_back_account_no || '').trim();
        const upi = String(row.revo_user_upi || '').trim();

        if (account) {
          const bankName = String(row.revo_user_bank_name || 'Bank account').trim();
          return {
            id: row.id ?? null,
            kind: 'bank' as const,
            title: `${bankName} ${this.maskAccount(account)}`.trim(),
            subtitle: String(row.revo_bank_holder_name || 'Bank payout').trim(),
            primary: isPrimary,
          };
        }

        if (upi) {
          return {
            id: row.id ?? null,
            kind: 'upi' as const,
            title: upi,
            subtitle: String(row.revo_upi_display_name || 'UPI payout').trim(),
            primary: isPrimary,
          };
        }

        return null;
      })
      .filter((row): row is NonNullable<typeof row> => row != null);
  }

  setAsPrimary(method: { id: string | number | null; primary: boolean }): void {
    if (!this.token || method.id == null || method.primary || this.settingPrimaryId != null) {
      return;
    }

    this.settingPrimaryId = method.id;
    this.saveMessage = '';
    this.saveError = '';
    this.cdr.detectChanges();

    this.apiService.setPrimaryBankUpi(this.token, method.id).subscribe({
      next: () => {
        this.saveMessage = 'Primary payout method updated.';
        this.settingPrimaryId = null;
        this.loadBankUpi();
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.saveError =
          err?.error?.message || 'Failed to set primary payout method.';
        this.settingPrimaryId = null;
        this.cdr.detectChanges();
      },
    });
  }

  isInvalid(form: FormGroup, field: string): boolean {
    const control = form.get(field);
    return !!(control && control.invalid && (control.dirty || control.touched));
  }

  private createMethod(
    payload: Record<string, string>,
    kind: 'bank' | 'upi',
  ): void {
    if (!this.token) {
      this.saveError = 'Please log in to manage bank and UPI details.';
      this.cdr.detectChanges();
      return;
    }

    this.saving = true;
    this.saveMessage = '';
    this.saveError = '';
    this.cdr.detectChanges();

    this.apiService.saveBankUpi(this.token, payload).subscribe({
      next: () => {
        this.saveMessage =
          kind === 'bank'
            ? 'Bank account added successfully.'
            : 'UPI method added successfully.';
        this.saving = false;
        if (kind === 'bank') {
          this.bankForm.reset({
            revo_bank_holder_name: '',
            revo_user_bank_name: '',
            revo_back_account_no: '',
            revo_bank_ifsc: '',
          });
        } else {
          this.upiForm.reset({
            revo_user_upi: '',
            revo_upi_display_name: '',
          });
        }
        this.loadBankUpi();
        this.cdr.detectChanges();
      },
      error: (err: any) => {
        this.saveError =
          err?.error?.message ||
          (err?.status === 409
            ? kind === 'bank'
              ? 'This bank account is already saved.'
              : 'This UPI ID is already saved.'
            : 'Failed to save payout method.');
        this.saving = false;
        this.cdr.detectChanges();
      },
    });
  }

  private normalizeRows(data: unknown): BankRow[] {
    if (Array.isArray(data)) {
      return data.filter((row) => row && typeof row === 'object') as BankRow[];
    }
    if (data && typeof data === 'object') {
      const row = data as BankRow;
      if (
        row.id != null ||
        row.revo_back_account_no ||
        row.revo_user_upi ||
        row.revo_user_bank_name ||
        row.revo_bank_holder_name
      ) {
        return [row];
      }
    }
    return [];
  }

  private maskAccount(account: string): string {
    const digits = String(account || '').replace(/\D/g, '');
    if (!digits) {
      return '';
    }
    return `···· ${digits.slice(-4)}`;
  }
}
