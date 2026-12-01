import { describe, expect, it, vi } from 'vitest';
import { ZodError, z } from 'zod';
import { ServiceError, UserError, inputMessage, publish, subscribeIssues, toIssue } from '../src/errors';

const leaks = /ZodError|TypeError|Network request failed|SQLITE|stack|at \w+ \(|\{|\[/i;

describe('error policy', () => {
  it('stays silent when the user cancels Apple sign-in', () => {
    expect(toIssue(Object.assign(new Error('The user canceled the authorization attempt'), { code: 'ERR_REQUEST_CANCELED' }), 'auth')).toBeNull();
  });
  it('turns network failures into an offline notice that matches the context', () => {
    const rates = toIssue(new TypeError('Network request failed'), 'rates')!;
    expect(rates.kind).toBe('offline');
    expect(rates.message).toMatch(/back online/);
    expect(toIssue(new TypeError('Network request failed'), 'sync')!.message).toMatch(/sync later/);
    expect(toIssue(new TypeError('Network request failed'))!.retryable).toBe(true);
  });
  it('treats aborted fetches as timeouts', () => {
    expect(toIssue(Object.assign(new Error('Aborted'), { name: 'AbortError' }), 'rates')!.kind).toBe('timeout');
  });
  it('maps provider HTTP failures without exposing status codes', () => {
    expect(toIssue(new ServiceError(422), 'rates')).toMatchObject({ kind: 'rates', retryable: false });
    const busy = toIssue(new ServiceError(503), 'rates')!;
    expect(busy.kind).toBe('service');
    expect(`${busy.title} ${busy.message}`).not.toMatch(/503/);
  });
  it('never leaks validation dumps from malformed provider data', () => {
    let failure: unknown;
    try { z.object({ rate: z.number() }).parse({ rate: 'x' }); } catch (e) { failure = e; }
    expect(failure).toBeInstanceOf(ZodError);
    const issue = toIssue(failure, 'rates')!;
    expect(issue.kind).toBe('service');
    expect(`${issue.title} ${issue.message}`).not.toMatch(leaks);
  });
  it('shows hand-written messages only for UserError', () => {
    expect(toIssue(new UserError('A rate for this currency pair is required.'))).toMatchObject({ kind: 'input', message: 'A rate for this currency pair is required.' });
    const unknown = toIssue(new Error('TypeError: undefined is not an object (evaluating \'a.b\')'))!;
    expect(unknown.kind).toBe('unknown');
    expect(`${unknown.title} ${unknown.message}`).not.toMatch(/undefined|evaluating/);
    expect(inputMessage(new Error('raw internals'), 'Enter a valid amount.')).toBe('Enter a valid amount.');
    expect(inputMessage(new UserError('Too long.'), 'x')).toBe('Too long.');
  });
  it('classifies storage, auth and purchase trouble', () => {
    expect(toIssue(new Error('SQLITE_FULL: database or disk is full'))!.kind).toBe('storage');
    expect(toIssue(Object.assign(new Error('invalid claim'), { name: 'AuthApiError' }))!.kind).toBe('auth');
    expect(toIssue(new Error('StoreKit unavailable'), 'purchase')!.kind).toBe('purchase');
    expect(toIssue(Object.assign(new Error('x'), { name: 'SessionEnded' }))).toMatchObject({ kind: 'auth', title: 'Sign in again to sync', retryable: false });
  });
  it('plain-object errors from Supabase get the same treatment', () => {
    expect(toIssue({ message: 'Failed to fetch', code: '' }, 'sync')!.kind).toBe('offline');
  });
  it('gives a stable short reference that carries no message text', () => {
    const a = toIssue(new Error('boom one'))!;
    expect(a.code).toMatch(/^PFX-ERR-[0-9A-Z]{4}$/);
    expect(toIssue(new Error('boom one'))!.code).toBe(a.code);
    expect(toIssue(new Error('boom two'))!.code).not.toBe(a.code);
  });
  it('collapses repeated identical issues but always delivers fatal ones', () => {
    const issue = toIssue(new Error('repeat'))!;
    const seen = vi.fn();
    const off = subscribeIssues(seen);
    publish(issue, false, 10_000); publish(issue, false, 10_500); publish(issue, false, 14_000); publish(issue, true, 14_100);
    off();
    expect(seen).toHaveBeenCalledTimes(3);
  });
});
