# Корзина сессий / Session trash

Плагин добавляет в меню сессии рабочего пространства пункт **«Переместить в корзину…»**, а в настройки — страницу **«Корзина»**.

## Что происходит

1. Корзина использует штатную архивацию DeepSeek Harness. Сессия скрывается из рабочего пространства, но её журнал остаётся в активном хранилище и доступен в штатном разделе «Архив». Если снять архивацию там, запись корзины и запрошенное удаление отменяются.
2. Плагин хранит только метаданные: срок, заголовок, исходное закрепление и намерение удаления. Членство в рабочем пространстве и позиция в списке не меняются.
3. Через **30 суток** после помещения в корзину плагин вызывает штатное окончательное удаление DSH. Оно удаляет сессию, её дочерние сессии-субагенты и боковые диалоги, а также ссылки на них в рабочем пространстве, архиве, закреплениях и производных индексах. Обычные форки и `rewind`-сессии остаются самостоятельными. Срок не продлевается; если DSH был выключен, удаление произойдёт при следующем запуске.
4. В корзине можно восстановить сессию или удалить её досрочно. Восстановление снимает штатную архивацию и возвращает исходное закрепление. Рабочее пространство, его позиция в списке и закрепление сохраняются, насколько они ещё существуют.

Работающую сессию плагин не останавливает: перемещение в корзину отклоняется, пока сессия выполняет работу. Загруженный, но простаивающий диалог можно убрать в корзину сразу; его окончательное удаление ждёт освобождения сессии и всех входящих в набор удаления потомков.

## Важные ограничения

- Нужен backend сессий, поддерживающий штатное окончательное удаление DSH (`SessionPersistence.capabilities().delete`). Поставляемый JSONL поддерживает удаление; SQLite — нет.
- Скрытие использует штатную архивацию, поэтому DSH может выполнить её обычные действия, например очистить чистый связанный worktree. Плагин сам не удаляет рабочие каталоги, ветки Git и вложения.
- Окончательное удаление выполняет DSH. Оно **не является безопасным стиранием**: резервные копии, экспорты, общие вложения, телеметрия и уже созданные копии данных могут сохранять содержимое.
- Если удаление уже запущено другим компонентом DSH, плагин сверяет индекс с состоянием DSH и убирает устаревшую запись. Ошибка, занятость сессии другим процессом или частичное удаление оставляют запись для повтора.
- Если DSH не запущен, автоматическая очистка выполняется при следующем запуске. Плагин не создаёт фоновую службу ОС.
- Версия 2.0 не переносит старые корзины 1.x. При обнаружении `roots.json` плагин показывает `LEGACY_TRASH`; старые элементы нужно восстановить или очистить версией 1.0.0.

## Настройки

В `cordis.patch.yml` можно изменить:

- `retentionDays` — срок хранения, по умолчанию 30;
- `stateDir` — необязательный каталог собственного индекса и блокировки плагина.

По умолчанию индекс хранится в каталоге `session-trash` текущего профиля DSH. Прежняя настройка `trashRoot` больше не используется.

## English

Moving a workspace session to the trash records a retention item and hides the session with DSH's standard archive. The log stays in DSH and is still visible to the standard archive until permanent deletion. Membership and position are not changed by the plugin. Unarchiving the session in DSH's archive cancels the trash record and any pending deletion.

The default retention is 30 days from moving to trash. Expiry calls DSH's native permanent deletion. That deletes the root, its subagent and side-conversation descendants, and their workspace, archive, pin, and derived-index references. Ordinary forks and rewind sessions remain independent. Maintenance runs at startup and periodically while DSH is running, so an expired item is removed at the first safe opportunity. A loaded session is never used as the reason to stop work: the plugin refuses to archive active work and defers permanent deletion while the root or any member of its deletion set is live. A cold session whose write lock is owned elsewhere is retried later.

Restore removes the archive marker and returns the original pin. DSH preserves workspace membership and order while the session is in the trash. Permanent deletion is not a secure erase; backups, exports, shared attachments, telemetry, and previously created derived data may retain content. Only backends that report native deletion support can use the trash. Version 2.0 does not modify or migrate 1.x trash roots; restore or empty them with version 1.0.0.
