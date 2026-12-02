import type { HandleClientError } from '@sveltejs/kit/hooks';
import { logService } from '#lib/services/logService.svelte.ts';
import { chunkMissing, reloadOnce } from '#lib/utils/staleBuild.ts';

/**
 * Клієнтська обробка помилок навігації, завантаження модулів і рендеру (ERROR-HANDLING-v10 § 2.2).
 * Всі неперехоплені клієнтські помилки фіксуються в logService для діагностичного звіту.
 */
export const handleError: HandleClientError = async ({ kind, error, event }) => {
	const message =
		kind === 'framework'
			? error.message
			: error instanceof Error
				? error.message
				: typeof error === 'object' && error !== null && 'message' in error
					? String((error as { message: unknown }).message)
					: String(error);

	const status =
		kind === 'framework'
			? error.status
			: typeof error === 'object' && error !== null && 'status' in error
				? Number((error as { status: unknown }).status)
				: 500;

	// Ігноруємо технічний шум браузера, який не є багом застосунку
	if (message.includes('ResizeObserver loop')) return;

	const route = event.route.id ?? 'unknown';
	if (kind === 'framework' && status < 500) {
		logService.warn('app', 'Client navigation error', { message, status, route, kind });
	} else {
		logService.error('app', 'Unhandled client error', { message, status, route, kind });
	}

	// Запасний шар відновлення: якщо на сервері вже новий деплой і старий чанк віддав 404,
	// свіже перезавантаження завантажує актуальну версію сторінки (VERSIONING-v10 § 6).
	if (chunkMissing(error) && reloadOnce(event.url.href)) {
		logService.warn('app', 'stale build — reloading', { to: event.url.pathname });
		return;
	}
};
