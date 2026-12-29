import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AnalysisSession, PredictionEvent } from '@/domain/entities/analysis';
import { causalStreamRepository } from '@/infrastructure/di/container';
import { ApiError } from '@/infrastructure/http/HttpClient';

const PAGE_SIZE = 50;
const describeError = (error: unknown): string =>
  error instanceof ApiError ? `${error.message} (${error.code})` : 'Không thể tải lịch sử phiên.';

export function useSessionHistory() {
  const [sessions, setSessions] = useState<AnalysisSession[]>([]);
  const [total, setTotal] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const modelFilter = searchParams.get('model_id') ?? '';
  const urlSessionId = searchParams.get('session_id') ?? '';

  const setModelFilter = useCallback((modelId: string) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (modelId) next.set('model_id', modelId);
      else next.delete('model_id');
      next.delete('session_id');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const [selectedId, setSelectedIdState] = useState(urlSessionId);
  const setSelectedId = useCallback((id: string) => {
    setSelectedIdState(id);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (id) next.set('session_id', id);
      else next.delete('session_id');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const [events, setEvents] = useState<PredictionEvent[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const moreController = useRef<AbortController | null>(null);
  const urlSessionIdRef = useRef(urlSessionId);
  urlSessionIdRef.current = urlSessionId;

  useEffect(() => {
    if (urlSessionId && urlSessionId !== selectedId) {
      setSelectedIdState(urlSessionId);
    }
  }, [urlSessionId, selectedId]);

  useEffect(() => {
    moreController.current?.abort();
    const controller = new AbortController();
    setSessionsLoading(true);
    setIsLoadingMore(false);
    setError('');
    causalStreamRepository.listSessions({ modelId: modelFilter || undefined, limit: PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setSessions(page.items);
        setTotal(page.total);
        setSelectedIdState((current) => {
          const preferred = urlSessionIdRef.current || current;
          if (preferred && page.items.some((item) => item.id === preferred)) return preferred;
          return page.items[0]?.id ?? '';
        });
      })
      .catch((requestError) => {
        if (!(requestError instanceof ApiError && requestError.code === 'REQUEST_ABORTED')) setError(describeError(requestError));
      })
      .finally(() => { if (!controller.signal.aborted) setSessionsLoading(false); });
    return () => controller.abort();
  }, [modelFilter, revision]);

  useEffect(() => {
    setEvents([]);
    if (!selectedId) {
      setEventsLoading(false);
      return;
    }
    const controller = new AbortController();
    setEventsLoading(true);
    causalStreamRepository.listSessionEvents(selectedId, controller.signal)
      .then((items) => { if (!controller.signal.aborted) setEvents(items); })
      .catch((requestError) => {
        if (!(requestError instanceof ApiError && requestError.code === 'REQUEST_ABORTED')) setError(describeError(requestError));
      })
      .finally(() => { if (!controller.signal.aborted) setEventsLoading(false); });
    return () => controller.abort();
  }, [selectedId, revision]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || sessions.length >= total) return;
    const controller = new AbortController();
    moreController.current = controller;
    setIsLoadingMore(true);
    try {
      const page = await causalStreamRepository.listSessions({
        modelId: modelFilter || undefined, limit: PAGE_SIZE, offset: sessions.length,
      }, controller.signal);
      if (!controller.signal.aborted) {
        setSessions((current) => [...current, ...page.items.filter((item) => !current.some((existing) => existing.id === item.id))]);
        setTotal(page.total);
      }
    } catch (requestError) {
      if (!(requestError instanceof ApiError && requestError.code === 'REQUEST_ABORTED')) setError(describeError(requestError));
    } finally {
      if (!controller.signal.aborted) setIsLoadingMore(false);
    }
  }, [isLoadingMore, modelFilter, sessions.length, total]);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const selectedSession = sessions.find((session) => session.id === selectedId) ?? null;
  return {
    sessions, total, modelFilter, setModelFilter, selectedId, selectedSession,
    events, sessionsLoading, eventsLoading, isLoadingMore, error, setSelectedId, loadMore, refresh,
  };
}
