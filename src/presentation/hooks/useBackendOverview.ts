import { useCallback, useEffect, useState } from 'react';
import type { ModelCatalogItem, ModelInfo, SystemStatus } from '@/domain/entities/analysis';
import { causalStreamRepository } from '@/infrastructure/di/container';
import { ApiError } from '@/infrastructure/http/HttpClient';

interface UseBackendOverviewOptions {
  includeModels?: boolean;
}

export function useBackendOverview(options: UseBackendOverviewOptions = {}) {
  const { includeModels = false } = options;
  const [system, setSystem] = useState<SystemStatus | null>(null);
  const [model, setModel] = useState<ModelInfo | null>(null);
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setError('');
    const tasks = [
      causalStreamRepository.getSystemStatus(controller.signal),
      causalStreamRepository.getModelInfo(controller.signal),
      ...(includeModels ? [causalStreamRepository.listModels(controller.signal)] : []),
    ] as const;

    Promise.allSettled(tasks).then((results) => {
      if (controller.signal.aborted) return;
      const [systemResult, modelResult, modelsResult] = results;
      if (systemResult.status === 'fulfilled') setSystem(systemResult.value as SystemStatus);
      if (modelResult.status === 'fulfilled') setModel(modelResult.value as ModelInfo);
      if (modelsResult && modelsResult.status === 'fulfilled') {
        setModels(modelsResult.value as ModelCatalogItem[]);
      }
      const failure = systemResult.status === 'rejected'
        ? systemResult.reason
        : modelResult.status === 'rejected'
          ? modelResult.reason
          : modelsResult && modelsResult.status === 'rejected'
            ? modelsResult.reason
            : null;
      if (failure && !(failure instanceof ApiError && failure.code === 'REQUEST_ABORTED')) {
        setError(failure instanceof ApiError ? `${failure.message} (${failure.code})` : 'Không thể tải trạng thái hệ thống.');
      }
      setUpdatedAt(new Date());
      setIsLoading(false);
    });
    return () => controller.abort();
  }, [revision, includeModels]);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  return { system, model, models, error, isLoading, updatedAt, refresh };
}
