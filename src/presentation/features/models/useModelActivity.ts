import { useEffect, useState } from 'react';
import { causalStreamRepository } from '@/infrastructure/di/container';

export interface ModelActivity {
  sessionCount: number;
  sampledSessions: number;
  captionCount: number;
  microStepCount: number;
  scenePopupCount: number;
  chapterSummaryCount: number;
  inferenceSamples: number;
  p50InferenceMs: number | null;
  p95InferenceMs: number | null;
  stepSamples: number;
  p50StepMs: number | null;
  p95StepMs: number | null;
  lastSessionAt: string | null;
}

const CAPTION_EVENT_TYPES = new Set([
  'person_caption',
  'scene_caption',
  'action_event',
  'scene_popup',
  'chapter_summary',
]);

const percentile = (values: number[], fraction: number): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(fraction * sorted.length) - 1]);
};

export function useModelActivity(modelId?: string, revision = 0) {
  const [activity, setActivity] = useState<ModelActivity | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!modelId) {
      setActivity(null);
      return;
    }
    const controller = new AbortController();
    setIsLoading(true);
    setError('');
    setActivity(null);
    causalStreamRepository.listSessions({ modelId, mode: 'LIVE', limit: 5 }, controller.signal)
      .then(async (page) => {
        const eventGroups = await Promise.all(page.items.map((session) => causalStreamRepository.listSessionEvents(session.id, controller.signal)));
        const events = eventGroups.flat();
        const captions = events.filter((event) => (
          (!event.eventType && (event.captionDecision === 'EMIT' || (!event.captionDecision && event.decision === 'SPEAK')))
          || (event.eventType != null && CAPTION_EVENT_TYPES.has(event.eventType))
        ));
        const inferenceTimes = events.flatMap((event) => (
          event.inferenceMs != null && (
            event.eventType === 'micro_step'
            || (event.eventType != null && CAPTION_EVENT_TYPES.has(event.eventType))
            || (!event.eventType && (event.captionDecision === 'EMIT' || (!event.captionDecision && event.decision === 'SPEAK')))
          )
            ? [event.inferenceMs] : []
        ));
        const stepTimes = events.flatMap((event) => (
          event.eventType === 'micro_step' && event.processingDelayMs != null
            ? [event.processingDelayMs] : []
        ));
        if (controller.signal.aborted) return;
        setActivity({
          sessionCount: page.total,
          sampledSessions: page.items.length,
          captionCount: captions.length,
          microStepCount: events.filter((event) => event.eventType === 'micro_step').length,
          scenePopupCount: events.filter((event) => event.eventType === 'scene_popup').length,
          chapterSummaryCount: events.filter((event) => event.eventType === 'chapter_summary').length,
          inferenceSamples: inferenceTimes.length,
          p50InferenceMs: percentile(inferenceTimes, 0.5),
          p95InferenceMs: percentile(inferenceTimes, 0.95),
          stepSamples: stepTimes.length,
          p50StepMs: percentile(stepTimes, 0.5),
          p95StepMs: percentile(stepTimes, 0.95),
          lastSessionAt: page.items[0]?.startedAt ?? page.items[0]?.createdAt ?? null,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Không thể tải số liệu từ lịch sử phiên.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [modelId, revision]);

  return { activity, isLoading, error };
}
