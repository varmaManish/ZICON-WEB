import { Component, computed, input, output } from '@angular/core';

/** Compact pager: range summary, page-size picker, prev/next and numbered pages with gaps. */
@Component({
  selector: 'app-pager',
  template: `
    @if (total() > 0) {
      <nav class="pager" aria-label="Pagination">
        <span class="range">{{ from() }}–{{ to() }} of {{ total() }}</span>
        <label class="size">Rows
          <select [value]="size()" (change)="sizeChange.emit(+$any($event.target).value)" aria-label="Rows per page">
            @for (n of sizes; track n) { <option [value]="n" [selected]="n === size()">{{ n }}</option> }
          </select>
        </label>
        <span class="grow"></span>
        <button type="button" [disabled]="page() <= 1" (click)="pageChange.emit(page() - 1)" aria-label="Previous page">‹</button>
        @for (p of pages(); track $index) {
          @if (p === 0) { <span class="gap">…</span> }
          @else { <button type="button" [class.on]="p === page()" [attr.aria-current]="p === page() ? 'page' : null" (click)="pageChange.emit(p)">{{ p }}</button> }
        }
        <button type="button" [disabled]="page() >= pageCount()" (click)="pageChange.emit(page() + 1)" aria-label="Next page">›</button>
      </nav>
    }
  `,
  styles: [`
    .pager { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border); font-size: 13px; color: var(--muted2); }
    .range { font: 500 12px var(--mono); }
    .size { display: inline-flex; align-items: center; gap: 6px; margin-left: 14px; }
    select { background: var(--bg); color: var(--strong); border: 1px solid var(--border); border-radius: 6px; padding: 4px 6px; font: inherit; }
    .grow { flex: 1; }
    button { min-width: 32px; height: 32px; padding: 0 8px; background: transparent; color: var(--text); border: 1px solid var(--border); border-radius: 6px; cursor: pointer; font: 500 13px var(--mono);
      transition: border-color .15s, color .15s, background-color .15s; }
    button:hover:not(:disabled):not(.on) { border-color: var(--accent); color: var(--accent-text); }
    button.on { background: var(--accent-soft); border-color: var(--accent-line); color: var(--accent-text); }
    button:disabled { opacity: .35; cursor: default; }
    .gap { padding: 0 2px; color: var(--muted); }
    @media (max-width: 600px) { .grow { display: none; } .size { margin-left: auto; } }
  `],
})
export class PagerComponent {
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();
  readonly sizeChange = output<number>();
  readonly sizes = [10, 25, 50, 100];

  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.size())));
  readonly from = computed(() => (this.page() - 1) * this.size() + 1);
  readonly to = computed(() => Math.min(this.total(), this.page() * this.size()));
  /** 0 marks a gap. Always shows first, last and a window around the current page. */
  readonly pages = computed(() => {
    const n = this.pageCount(), c = this.page(), out: number[] = [];
    for (let i = 1; i <= n; i++) {
      if (i === 1 || i === n || Math.abs(i - c) <= 1) out.push(i);
      else if (out[out.length - 1] !== 0) out.push(0);
    }
    return out;
  });
}
