import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

export interface PromoteOverlayResult {
  less: number;
  googlesheet_url: string;
}

@Component({
  selector: 'app-promote-overlay',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './promote-overlay.html',
  styleUrl: './promote-overlay.css',
})
export class PromoteOverlay implements OnChanges {
  @Input() open = false;
  @Input() productName = '';
  @Input() initialLess: number | string | null = null;
  @Input() initialSheet = '';
  @Input() submitting = false;
  /** When true, Google Sheet field is shown (mediator promote). */
  @Input() showGoogleSheet = true;

  @Output() cancel = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<PromoteOverlayResult>();

  /** number inputs bind a number via ngModel — coerce before string ops */
  lessInput: string | number = '';
  sheetInput = '';
  error = '';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] && this.open) {
      this.lessInput =
        this.initialLess === null || this.initialLess === undefined || this.initialLess === ''
          ? ''
          : String(this.initialLess);
      this.sheetInput = this.initialSheet || '';
      this.error = '';
    }
  }

  onCancel(): void {
    if (this.submitting) {
      return;
    }
    this.cancel.emit();
  }

  onConfirm(): void {
    if (this.submitting) {
      return;
    }
    const trimmed = String(this.lessInput ?? '').trim();
    if (trimmed === '') {
      this.error = 'Less amount is required.';
      return;
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value) || value < 0) {
      this.error = 'Enter a valid less amount (0 or greater).';
      return;
    }

    const sheet = String(this.sheetInput ?? '').trim();
    if (sheet && !/^https?:\/\/.+/i.test(sheet)) {
      this.error = 'Enter a valid Google Sheet URL, or leave it blank.';
      return;
    }

    this.error = '';
    this.confirm.emit({
      less: Math.round(value * 100) / 100,
      googlesheet_url: sheet,
    });
  }
}
