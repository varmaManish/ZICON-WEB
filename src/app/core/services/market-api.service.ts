import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CandleHistoryResponse,
  MarketSymbol,
  SymbolQuote,
  Timeframe,
} from '../models/market.models';

export interface SymbolsResponse {
  count: number;
  results: MarketSymbol[];
}

export interface QuotesResponse {
  count: number;
  results: SymbolQuote[];
}

export interface LoginResponse {
  access: string;
  refresh: string;
}

export interface ChartLayoutDto {
  id: string;
  name: string;
  active_symbol: string;
  timeframe: Timeframe;
  indicators: Record<string, unknown>[];
  updated_at: string;
}

@Injectable({ providedIn: 'root' })
export class MarketApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiBaseUrl;

  getSymbols(): Observable<SymbolsResponse> {
    return this.http.get<SymbolsResponse>(`${this.baseUrl}/symbols/`);
  }

  getQuotes(tickers: string[]): Observable<QuotesResponse> {
    const params = new HttpParams().set('symbols', tickers.join(','));
    return this.http.get<QuotesResponse>(`${this.baseUrl}/symbols/quotes/`, { params });
  }

  getCandles(
    symbol: string,
    timeframe: Timeframe,
    limit = 300
  ): Observable<CandleHistoryResponse> {
    const params = new HttpParams()
      .set('symbol', symbol)
      .set('timeframe', timeframe)
      .set('limit', limit.toString());
    return this.http.get<CandleHistoryResponse>(`${this.baseUrl}/candles/`, { params });
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.baseUrl}/auth/login/`, { email, password });
  }

  getLayouts(accessToken: string): Observable<ChartLayoutDto[]> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${accessToken}` });
    return this.http.get<ChartLayoutDto[]>(`${this.baseUrl}/workspace/layouts/`, { headers });
  }

  updateLayout(
    accessToken: string,
    layoutId: string,
    payload: Partial<Pick<ChartLayoutDto, 'active_symbol' | 'timeframe' | 'name'>>
  ): Observable<ChartLayoutDto> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${accessToken}` });
    return this.http.patch<ChartLayoutDto>(
      `${this.baseUrl}/workspace/layouts/${layoutId}/`,
      payload,
      { headers }
    );
  }
}