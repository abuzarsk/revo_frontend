import { ChangeDetectorRef, Component, HostListener, inject, Inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Apiservice } from '../../../services/apiservice';
import { environment } from '../../../environments/environment';
import { STORAGE_KEYS } from '../../../constants';

declare var google: any;

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.css'],
})
export class LoginComponent {
  loginForm: FormGroup;
  protected submitted = false;
  protected hidePassword = true;
  protected error: string | null = null;
  private platformId = inject(PLATFORM_ID);

  private googleInitialized = false;
  private lastGoogleButtonWidth = 0;

  constructor(
    private fb: FormBuilder,
    @Inject(Apiservice) private apiservice: Apiservice,
    private cdr: ChangeDetectorRef,
    private router: Router
  ) {
    this.loginForm = this.fb.group({
      value: ['', [Validators.required]],
      password: ['', [Validators.required]],
      rememberMe: [false],
    });
  }

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.initGoogleSignIn();
  }

  ngAfterViewInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.waitForGoogleAndRender();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.renderGoogleButton(true);
  }

  private waitForGoogleAndRender(attempts = 0): void {
    if (typeof google !== 'undefined' && google.accounts?.id) {
      this.initGoogleSignIn();
      this.renderGoogleButton(true);
      return;
    }

    if (attempts < 30) {
      setTimeout(() => this.waitForGoogleAndRender(attempts + 1), 100);
    }
  }

  private initGoogleSignIn(): void {
    if (typeof google === 'undefined' || !google.accounts?.id) {
      console.warn('Google Identity script not loaded; skipping Google login init.');
      return;
    }

    const clientId = String(environment.googleClientId || '').trim();
    if (!clientId) {
      console.warn('Google client ID is missing; Google sign-in will not show accounts.');
      return;
    }

    if (this.googleInitialized) {
      return;
    }

    google.accounts.id.initialize({
      client_id: clientId,
      callback: (response: any) => {
        this.handleGoogleLogin(response);
      },
      auto_select: false,
      cancel_on_tap_outside: true,
    });

    this.googleInitialized = true;
  }

  private renderGoogleButton(force = false): void {
    if (typeof google === 'undefined' || !google.accounts?.id) {
      return;
    }

    if (!String(environment.googleClientId || '').trim()) {
      return;
    }

    const buttonHost = document.getElementById('googleBtn');
    const width = this.getGoogleButtonWidth(buttonHost);
    if (!buttonHost || (!force && width === this.lastGoogleButtonWidth)) {
      return;
    }

    buttonHost.innerHTML = '';
    google.accounts.id.renderButton(buttonHost, {
      theme: 'outline',
      size: 'large',
      shape: 'rectangular',
      width,
      text: 'continue_with',
    });

    this.lastGoogleButtonWidth = width;
    this.cdr.detectChanges();
  }

  private getGoogleButtonWidth(buttonHost: HTMLElement | null): number {
    const containerWidth =
      buttonHost?.parentElement?.clientWidth ??
      buttonHost?.closest('.login-card')?.clientWidth ??
      320;

    return Math.max(200, Math.floor(containerWidth));
  }

  handleGoogleLogin(response: any) {
    this.error = null;
    this.apiservice.googleLogin(response.credential).subscribe({
      next: (res: any) => {
        if (res?.data?.token) {
          localStorage.setItem(STORAGE_KEYS.TOKEN_OBJ, JSON.stringify(res.data));
          localStorage.setItem(
            STORAGE_KEYS.CURRENT_ROLE,
            JSON.stringify(res.data.user.default_role),
          );
          this.router.navigate(['/dashboard']);
          return;
        }
        this.setLoginError(res?.message || 'Google sign-in failed. Please try again.');
      },
      error: (err: unknown) => {
        this.setLoginError(this.extractLoginError(err, 'Google sign-in failed. Please try again.'));
      },
    });
  }

  get email() {
    return this.loginForm.get('email');
  }

  get password() {
    return this.loginForm.get('password');
  }

  protected onSubmit(): void {
    this.submitted = true;
    this.error = null;

    if (!this.loginForm.valid) {
      this.cdr.detectChanges();
      return;
    }

    if (!this.loginForm.value.value || !this.loginForm.value.password) {
      this.setLoginError('Email/Phone and Password are required.');
      return;
    }

    const value = String(this.loginForm.value.value || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^\d{10,15}$/;
    const isEmail = emailRegex.test(value);
    const isPhone = phoneRegex.test(value);

    if (!isEmail && !isPhone) {
      this.setLoginError('Enter a valid email or phone number.');
      return;
    }

    const obj: Record<string, unknown> = {
      ...this.loginForm.value,
      value,
      emailormobile: isEmail ? 'EMAIL' : 'MOBILE',
    };

    this.apiservice.login(obj).subscribe({
      next: (res: any) => {
        if (res?.data?.token) {
          localStorage.setItem(STORAGE_KEYS.TOKEN_OBJ, JSON.stringify(res.data));
          localStorage.setItem(
            STORAGE_KEYS.CURRENT_ROLE,
            JSON.stringify(res.data.user.default_role),
          );
          this.router.navigate(['/dashboard']);
          return;
        }
        this.setLoginError(res?.message || 'Login failed. Please try again.');
      },
      error: (err: unknown) => {
        this.setLoginError(this.extractLoginError(err, 'Invalid credentials. Please try again.'));
      },
    });
  }

  private extractLoginError(err: unknown, fallback: string): string {
    const httpErr = err as {
      error?: { message?: string } | string;
      message?: string;
      status?: number;
    };
    const body = httpErr?.error;
    if (typeof body === 'string' && body.trim()) {
      return body.trim();
    }
    if (body && typeof body === 'object' && typeof body.message === 'string' && body.message.trim()) {
      return body.message.trim();
    }
    if (typeof httpErr?.message === 'string' && httpErr.message.trim() && !httpErr.message.startsWith('Http failure')) {
      return httpErr.message.trim();
    }
    if (httpErr?.status === 401) {
      return 'Invalid credentials. Please try again.';
    }
    if (httpErr?.status === 400) {
      return 'Email or phone and password are required.';
    }
    return fallback;
  }

  private setLoginError(message: string): void {
    this.error = message;
    this.cdr.detectChanges();
  }

  protected togglePasswordVisibility(): void {
    this.hidePassword = !this.hidePassword;
  }
}
