window.__ModuleLoader__.load({
  id: 'dsh-session-trash',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useRef, useState, useSyncExternalStore } = React

    const API_URL = new URL('/session-trash/api', window.location.origin).toString()

    const CSS = `
      .dst-page { color: var(--dsw-alias-label-primary); width: 100%; max-width: 820px; padding: 4px 0 40px; }
      .dst-title { margin: 0; font-size: 24px; line-height: 1.25; font-weight: 600; letter-spacing: -0.015em; }
      .dst-intro { margin: 8px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.55; }
      .dst-rule { height: 1px; margin: 20px 0; background: var(--dsw-alias-border-l1); border: 0; }
      .dst-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; }
      .dst-count { color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .dst-list { display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
      .dst-card { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 16px 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
      .dst-card-main { min-width: 0; flex: 1; }
      .dst-card-title { margin: 0; font-size: 14px; line-height: 1.4; font-weight: 550; overflow-wrap: anywhere; }
      .dst-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.45; }
      .dst-status { display: inline-flex; align-items: center; margin-top: 8px; padding: 2px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
      .dst-status[data-kind="due"] { color: var(--dsw-alias-state-warn-primary); }
      .dst-status[data-kind="error"] { color: var(--dsw-alias-state-error-primary); }
      .dst-card-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; flex: 0 0 auto; }
      .dst-btn { appearance: none; display: inline-flex; align-items: center; justify-content: center; min-height: 30px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; line-height: 1.2; cursor: pointer; white-space: nowrap; }
      .dst-btn:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); }
      .dst-btn:focus-visible, .dst-menu-item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
      .dst-btn:disabled { opacity: 0.48; cursor: default; }
      .dst-btn--primary { border-color: transparent; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }
      .dst-btn--primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); filter: brightness(1.06); }
      .dst-btn--danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
      .dst-empty { display: grid; justify-items: center; gap: 5px; padding: 48px 20px; border: 1px dashed var(--dsw-alias-border-l1); border-radius: 12px; text-align: center; }
      .dst-empty-title { font-size: 14px; font-weight: 550; }
      .dst-empty-copy { max-width: 430px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }
      .dst-alert { margin: 14px 0; padding: 12px 14px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 10px; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 1.5; }
      .dst-note { margin: 18px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.55; }
      .dst-menu-item { appearance: none; display: flex; width: 100%; box-sizing: border-box; align-items: center; padding: 6px 10px; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 1.35; text-align: left; cursor: pointer; }
      .dst-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }
      .dst-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 20px; background: rgba(0, 0, 0, 0.38); }
      .dst-dialog { width: min(460px, 100%); box-sizing: border-box; padding: 22px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 16px; background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); box-shadow: 0 18px 60px rgba(0, 0, 0, 0.24); }
      .dst-dialog h2 { margin: 0; font-size: 18px; line-height: 1.3; font-weight: 600; }
      .dst-dialog p { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
      .dst-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
      .dst-toast { position: fixed; left: 50%; bottom: 28px; z-index: 1100; max-width: min(520px, calc(100vw - 32px)); transform: translateX(-50%); padding: 10px 14px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); box-shadow: 0 8px 30px rgba(0, 0, 0, 0.18); font-size: 12px; line-height: 1.5; }
    `

    const STR = {
      ru: {
        nav: 'Корзина',
        heading: 'Корзина сессий',
        intro: 'Сессии остаются восстановимыми 30 дней. При помещении в корзину сессия скрывается штатным архивом DSH; журнал и место в рабочем пространстве сохраняются до окончательного удаления.',
        loading: 'Загрузка…',
        retry: 'Повторить',
        emptyTitle: 'Корзина пуста',
        emptyCopy: 'Переместить сессию сюда можно из меню «…» в списке рабочего пространства.',
        emptyTrash: 'Очистить корзину',
        count: 'Записей: {count}',
        workspace: 'Проект',
        noWorkspace: 'Без проекта',
        deletedAt: 'В корзине с {date}',
        deleteAt: 'Автоудаление: {date}',
        dueWaiting: 'Срок истёк — удаление после завершения сессии',
        requestedWaiting: 'Будет удалено после завершения сессии',
        statusAwaiting: 'Ожидает завершения сессии',
        statusPending: 'Сохранение состояния',
        statusStored: 'В корзине',
        statusPurging: 'Удаляется',
        statusError: 'Требует внимания',
        restore: 'Восстановить',
        deleteNow: 'Удалить навсегда',
        restoreWorking: 'Восстанавливаем…',
        actionError: 'Не удалось выполнить действие',
        loadError: 'Не удалось открыть корзину',
        unavailableTitle: 'Корзина недоступна',
        unsupportedBackend: 'Текущий backend сессий не поддерживает окончательное удаление. Файлы не изменялись.',
        inUse: 'Корзину сейчас использует другой запущенный экземпляр DSH.',
        noAccess: 'Управлять корзиной может только владелец этого компьютера.',
        legacyTrash: 'Найдена корзина версии 1.x. Восстановите её элементы с помощью версии 1.0.0: новая версия не изменяет старые данные.',
        alreadyArchived: 'Эта сессия уже находится в штатном архиве DeepSeek Harness.',
        note: 'Плагин использует штатные архивацию и окончательное удаление DeepSeek Harness. Пока сессия в корзине, её журнал остаётся доступен штатному архиву. Окончательное удаление охватывает сессию, её дочерние сессии-субагенты и боковые диалоги. Рабочие файлы, ветки, вложения, резервные копии и экспорты не стираются; это не безопасное стирание. Штатная архивация может выполнить свои обычные действия, например очистку чистого связанного worktree.',
        menuMove: 'Переместить в корзину…',
        confirmMoveTitle: 'Переместить сессию в корзину?',
        confirmMoveBody: '«{title}» будет скрыта из рабочего пространства и восстановима в течение 30 дней. Журнал останется в штатном архиве DSH до окончательного удаления, которое произойдёт без дополнительного подтверждения.',
        confirmMoveArchive: 'Скрытие использует штатную архивацию DSH, поэтому могут выполниться её обычные действия, включая очистку чистого связанного worktree.',
        confirmMoveLive: 'Сессия ещё загружена. Она будет скрыта сейчас, а окончательное удаление произойдёт только после освобождения сессии.',
        confirmDeleteTitle: 'Удалить запись навсегда?',
        confirmDeleteBody: '«{title}» больше нельзя будет восстановить. DeepSeek Harness удалит журнал сессии, её дочерние сессии-субагенты и боковые диалоги без возможности отмены.',
        confirmDeleteLive: 'Сессия ещё используется. Удаление произойдёт сразу после того, как она освободится.',
        confirmEmptyTitle: 'Очистить корзину?',
        confirmEmptyBody: 'Все записи будут удалены без возможности восстановления. Загруженные сессии будут удалены после освобождения.',
        continue: 'Продолжить',
        cancel: 'Отмена',
        deleteConfirm: 'Удалить навсегда',
        clearConfirm: 'Очистить',
        movedToast: 'Сессия перемещена в корзину. Восстановить её можно в «Настройки → Корзина».',
        restoredToast: 'Сессия восстановлена.',
        restoredWarn: 'Сессия восстановлена, но не в исходном рабочем пространстве. Проверьте раздел «Разгруппировано».',
        deletedToast: 'Запись удалена из корзины.',
        cleanupScheduledToast: 'Удаление запланировано. Журнал будет удалён после завершения сессии.',
        emptiedToast: 'Готово. Записи удаляются; загруженные сессии ожидают освобождения.',
        busy: 'Выполняется…',
        liveWarning: 'Сессия сейчас используется, файлы пока не тронуты.',
        errorTitle: 'Действие не выполнено',
        close: 'Закрыть',
        unknownError: 'Неизвестная ошибка. Попробуйте ещё раз.',
        errorActive: 'Сессия ещё выполняет работу. Остановите её и повторите перемещение.',
        errorAlreadyArchived: 'Сессия уже находится в штатном архиве DSH. Откройте штатный архив, чтобы управлять ею.',
        errorNotInWorkspace: 'Эта сессия уже не состоит в рабочем пространстве.',
        errorNotPersisted: 'Сессия уже не существует или ещё не успела появиться. Обновите список и попробуйте снова.',
        errorAlready: 'Эта сессия уже находится в корзине.',
        errorPartial: 'Удалена только часть сессии. Запись оставлена в корзине для повтора.',
        errorGeneral: 'Проверьте доступ к хранилищу сессий и повторите действие.',
        dueIn: 'Будет удалено: {date}',
        noDeleteAt: 'Срок удаления ещё не назначен',
        titleFallback: 'Сессия без названия',
      },
      en: {
        nav: 'Trash',
        heading: 'Session trash',
        intro: 'Sessions stay recoverable for 30 days. Moving one to the trash hides it with DSH’s standard archive; its log and workspace position stay intact until permanent deletion.',
        loading: 'Loading…',
        retry: 'Retry',
        emptyTitle: 'The trash is empty',
        emptyCopy: 'Move a session here from the “…” menu beside it in the workspace list.',
        emptyTrash: 'Empty trash',
        count: 'Items: {count}',
        workspace: 'Workspace',
        noWorkspace: 'No workspace',
        deletedAt: 'In trash since {date}',
        deleteAt: 'Auto-delete: {date}',
        dueWaiting: 'Expired — deletion will run after the session finishes',
        requestedWaiting: 'Will be deleted after the session finishes',
        statusAwaiting: 'Waiting for the session to finish',
        statusPending: 'Saving the state',
        statusStored: 'In trash',
        statusPurging: 'Deleting',
        statusError: 'Needs attention',
        restore: 'Restore',
        deleteNow: 'Delete permanently',
        restoreWorking: 'Restoring…',
        actionError: 'The action could not be completed',
        loadError: 'The trash could not be opened',
        unavailableTitle: 'Trash unavailable',
        unsupportedBackend: 'The current session backend does not support permanent deletion. No files were changed.',
        inUse: 'Another running DeepSeek Harness instance is using this trash.',
        noAccess: 'Only the owner of this computer may manage the trash.',
        legacyTrash: 'Session trash 1.x data was found. Restore its items with version 1.0.0; this version does not modify the old data.',
        alreadyArchived: 'This session is already in DeepSeek Harness’s standard archive.',
        note: 'The plugin uses DeepSeek Harness’s standard archive and permanent deletion. While an item is in the trash, its log remains available to the standard archive. Permanent deletion covers the session, its subagent descendants, and side conversations. Workspace files, branches, attachments, backups, and exports are not erased; this is not a secure erase. Standard archiving may run its usual follow-ups, such as reclaiming a clean linked worktree.',
        menuMove: 'Move to trash…',
        confirmMoveTitle: 'Move this session to the trash?',
        confirmMoveBody: '“{title}” will be hidden from its workspace and can be restored for 30 days. Its log stays in DSH’s standard archive until permanent deletion, which follows without another confirmation.',
        confirmMoveArchive: 'Hiding uses DSH archiving, so its normal follow-ups can run, including reclamation of a clean linked worktree.',
        confirmMoveLive: 'This session is still loaded. It will be hidden now, but permanent deletion waits until the session is released.',
        confirmDeleteTitle: 'Delete this item permanently?',
        confirmDeleteBody: '“{title}” will no longer be recoverable. DeepSeek Harness will delete its session log, subagent descendants, and side conversations with no undo.',
        confirmDeleteLive: 'The session is still in use. Deletion will run as soon as it is released.',
        confirmEmptyTitle: 'Empty the trash?',
        confirmEmptyBody: 'Every item will be deleted with no recovery. Loaded sessions will be deleted after they are released.',
        continue: 'Continue',
        cancel: 'Cancel',
        deleteConfirm: 'Delete permanently',
        clearConfirm: 'Empty',
        movedToast: 'Moved to trash. Restore it from “Settings → Trash”.',
        restoredToast: 'Session restored.',
        restoredWarn: 'The session was restored, but not to its original workspace. Check “Ungrouped”.',
        deletedToast: 'The item was deleted from the trash.',
        cleanupScheduledToast: 'Deletion scheduled. The log will be removed after the session finishes.',
        emptiedToast: 'Done. Stored items are being deleted; loaded sessions wait until they are released.',
        busy: 'Working…',
        liveWarning: 'The session is currently in use; its files have not been touched.',
        errorTitle: 'The action was not completed',
        close: 'Close',
        unknownError: 'Unknown error. Try again.',
        errorActive: 'The session still has running work. Stop it and try moving it again.',
        errorAlreadyArchived: 'This session is already in DSH’s standard archive. Manage it from the standard archive instead.',
        errorNotInWorkspace: 'This session is no longer part of a workspace.',
        errorNotPersisted: 'This session no longer exists or is not ready yet. Refresh the list and try again.',
        errorAlready: 'This session is already in the trash.',
        errorPartial: 'Only part of the session was deleted. The item remains in the trash for another attempt.',
        errorGeneral: 'Check access to the session store and try again.',
        dueIn: 'Will be deleted: {date}',
        noDeleteAt: 'No deletion date yet',
        titleFallback: 'Untitled session',
      },
    }

    function activeLanguage(ctx) {
      const active = String(ctx.locale?.getLocale?.().active ?? ctx.locale?.getSnapshot?.().active ?? 'en').toLowerCase()
      return active.startsWith('ru') ? 'ru' : 'en'
    }

    function fill(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (whole, key) => values[key] === undefined ? whole : String(values[key]))
    }

    function dateText(ms, lang) {
      try {
        return new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-US', {
          day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
        }).format(new Date(ms))
      } catch {
        return new Date(ms).toLocaleString()
      }
    }

    class ApiError extends Error {
      constructor(code, message, details) {
        super(message)
        this.code = code
        this.details = details
      }
    }

    async function api(method, body) {
      let response
      try {
        response = await fetch(API_URL, {
          method,
          cache: 'no-store',
          credentials: 'same-origin',
          headers: method === 'POST' ? { 'content-type': 'application/json' } : undefined,
          body: method === 'POST' ? JSON.stringify(body) : undefined,
        })
      } catch (error) {
        throw new ApiError('NETWORK', error instanceof Error ? error.message : String(error))
      }
      let payload
      try {
        payload = await response.json()
      } catch {
        throw new ApiError(response.status === 401 || response.status === 403 ? 'FORBIDDEN' : 'BAD_RESPONSE', `HTTP ${response.status}`)
      }
      if (!response.ok || !payload?.ok) {
        throw new ApiError(payload?.error?.code ?? 'UNKNOWN', payload?.error?.message ?? `HTTP ${response.status}`, payload?.error?.details)
      }
      return payload.value
    }

    // One small external store lets menu and settings actions share a dialog
    // rendered by the root-level overlay contribution.
    const overlay = {
      state: { confirm: null, busy: false, error: null, toast: null },
      listeners: new Set(),
      toastTimer: undefined,
      emit(next) {
        this.state = next
        for (const listener of this.listeners) listener()
      },
      subscribe(listener) {
        this.listeners.add(listener)
        return () => this.listeners.delete(listener)
      },
      snapshot() { return this.state },
      openConfirm(confirm) {
        this.emit({ ...this.state, confirm: { id: Date.now() + Math.random(), ...confirm }, busy: false, error: null })
      },
      closeConfirm() {
        if (this.state.busy) return
        this.emit({ ...this.state, confirm: null, busy: false, error: null })
      },
      async runConfirm() {
        const confirm = this.state.confirm
        if (!confirm || this.state.busy) return
        this.emit({ ...this.state, busy: true, error: null })
        try {
          const result = await confirm.action()
          this.emit({ ...this.state, confirm: null, busy: false, error: null })
          if (confirm.toast) this.toast(confirm.toast)
          confirm.onDone?.(result)
        } catch (error) {
          this.emit({ ...this.state, busy: false, error })
        }
      },
      toast(message, duration = 6500) {
        if (this.toastTimer) clearTimeout(this.toastTimer)
        this.emit({ ...this.state, toast: message })
        this.toastTimer = setTimeout(() => {
          if (this.state.toast === message) this.emit({ ...this.state, toast: null })
          this.toastTimer = undefined
        }, duration)
      },
    }

    function errorMessage(error, t) {
      switch (error?.code) {
        case 'SESSION_ACTIVE': return t.errorActive
        case 'ALREADY_ARCHIVED': return t.alreadyArchived
        case 'NOT_IN_WORKSPACE': return t.errorNotInWorkspace
        case 'NOT_PERSISTED': return t.errorNotPersisted
        case 'ALREADY_IN_TRASH': return t.errorAlready
        case 'PARTIAL_DELETE': return t.errorPartial
        case 'DELETE_FAILED': return t.errorGeneral
        case 'LEGACY_TRASH': return t.legacyTrash
        case 'IN_USE': return t.inUse
        case 'UNSUPPORTED_BACKEND': return t.unsupportedBackend
        case 'INVALID_CONFIG': return t.errorGeneral
        case 'FORBIDDEN': return t.noAccess
        default: return error?.message || t.unknownError
      }
    }

    function ConfirmOverlay({ lang }) {
      const snapshot = useSyncExternalStore(
        listener => overlay.subscribe(listener),
        () => overlay.snapshot(),
      )
      const t = STR[lang]
      const confirm = snapshot.confirm
      const dialogRef = useRef(null)
      const cancelRef = useRef(null)

      useEffect(() => {
        if (!confirm) return undefined
        const previous = document.activeElement
        cancelRef.current?.focus?.()
        const onKeyDown = event => {
          if (event.key === 'Escape' && !snapshot.busy) {
            event.preventDefault()
            overlay.closeConfirm()
          }
          if (event.key === 'Tab' && dialogRef.current) {
            const focusable = [...dialogRef.current.querySelectorAll('button:not([disabled])')]
            if (focusable.length === 0) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault()
              last.focus()
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault()
              first.focus()
            }
          }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('keydown', onKeyDown)
          if (previous && typeof previous.focus === 'function') previous.focus()
        }
      }, [confirm?.id])

      const content = []
      if (confirm) {
        content.push(h('div', {
          className: 'dst-backdrop',
          key: 'dialog',
          onMouseDown: event => { if (event.target === event.currentTarget && !snapshot.busy) overlay.closeConfirm() },
        }, h('div', {
          ref: dialogRef,
          className: 'dst-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'dst-confirm-title',
          'aria-describedby': 'dst-confirm-body',
        },
        h('h2', { id: 'dst-confirm-title' }, confirm.title),
        h('div', { id: 'dst-confirm-body' }, (confirm.body || []).map((line, index) =>
          h('p', { key: index }, line))),
        snapshot.error ? h('div', { className: 'dst-alert', role: 'alert' }, errorMessage(snapshot.error, t)) : null,
        h('div', { className: 'dst-dialog-actions' },
          h('button', {
            ref: cancelRef,
            type: 'button',
            className: 'dst-btn',
            disabled: snapshot.busy,
            onClick: () => overlay.closeConfirm(),
          }, t.cancel),
          h('button', {
            type: 'button',
            className: `dst-btn ${confirm.danger ? 'dst-btn--danger' : 'dst-btn--primary'}`,
            disabled: snapshot.busy,
            onClick: () => { void overlay.runConfirm() },
          }, snapshot.busy ? t.busy : confirm.confirmLabel),
        ))))
      }
      if (snapshot.toast) {
        content.push(h('div', { key: 'toast', className: 'dst-toast', role: 'status', 'aria-live': 'polite' }, snapshot.toast))
      }
      return h(React.Fragment, null, h('style', null, CSS), ...content)
    }

    function TrashPage({ lang }) {
      const t = STR[lang]
      const [view, setView] = useState({ phase: 'loading', data: null, error: null })
      const [busyId, setBusyId] = useState(null)
      const [dialog, setDialog] = useState(null)
      const [dialogBusy, setDialogBusy] = useState(false)
      const [dialogError, setDialogError] = useState(null)
      const cancelDialogRef = useRef(null)
      const mounted = useRef(true)

      const load = useCallback(async () => {
        try {
          const data = await api('GET')
          if (mounted.current) setView({ phase: 'ready', data, error: null })
        } catch (error) {
          if (mounted.current) setView(current => ({ phase: current.data ? 'ready' : 'error', data: current.data, error }))
        }
      }, [])

      useEffect(() => {
        mounted.current = true
        void load()
        const timer = setInterval(() => {
          if (!document.hidden) void load()
        }, 5000)
        return () => {
          mounted.current = false
          clearInterval(timer)
        }
      }, [load])

      const closeDialog = () => {
        if (dialogBusy) return
        setDialog(null)
        setDialogError(null)
      }

      useEffect(() => {
        if (!dialog) return undefined
        cancelDialogRef.current?.focus?.()
        const onKeyDown = event => {
          if (event.key === 'Escape' && !dialogBusy) {
            event.preventDefault()
            event.stopPropagation()
            closeDialog()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [dialog, dialogBusy])

      const runDialog = async () => {
        if (!dialog || dialogBusy) return
        const current = dialog
        setDialogBusy(true)
        setDialogError(null)
        try {
          await current.action()
          setDialog(null)
          if (current.toast) overlay.toast(current.toast)
        } catch (error) {
          setDialogError(error)
        } finally {
          setDialogBusy(false)
        }
      }

      const restore = async item => {
        if (busyId) return
        setBusyId(item.id)
        try {
          const next = await api('POST', { action: 'restore', id: item.id })
          setView({ phase: 'ready', data: next, error: null })
          overlay.toast(next.warnings && next.warnings.length ? t.restoredWarn : t.restoredToast)
        } catch (error) {
          overlay.toast(errorMessage(error, t), 9000)
        } finally {
          setBusyId(null)
        }
      }

      const askDelete = item => {
        setDialogError(null)
        setDialog({
          title: t.confirmDeleteTitle,
          body: [
            fill(t.confirmDeleteBody, { title: item.title || t.titleFallback }),
            ...(item.live ? [t.confirmDeleteLive] : []),
          ],
          confirmLabel: t.deleteConfirm,
          danger: true,
          action: async () => {
            const next = await api('POST', { action: 'deleteNow', id: item.id })
            setView({ phase: 'ready', data: next, error: null })
            return next
          },
          toast: item.live ? t.cleanupScheduledToast : t.deletedToast,
        })
      }

      const askEmpty = () => {
        setDialogError(null)
        setDialog({
          title: t.confirmEmptyTitle,
          body: [t.confirmEmptyBody],
          confirmLabel: t.clearConfirm,
          danger: true,
          action: async () => {
            const next = await api('POST', { action: 'empty' })
            setView({ phase: 'ready', data: next, error: null })
            return next
          },
          toast: t.emptiedToast,
        })
      }

      const status = item => {
        switch (item.status) {
          case 'awaiting-live':
            if (item.purgeRequested) return { kind: 'due', text: t.requestedWaiting }
            if (Date.now() >= item.purgeAt) return { kind: 'due', text: t.dueWaiting }
            return { kind: 'wait', text: t.statusAwaiting }
          case 'pending':
          case 'settling':
            return { kind: 'wait', text: t.statusPending }
          case 'stored':
            return { kind: 'ok', text: t.statusStored }
          case 'purging':
            return { kind: 'due', text: t.statusPurging }
          default:
            return { kind: 'error', text: t.statusError }
        }
      }

      const body = []
      if (view.phase === 'loading') {
        body.push(h('div', { key: 'loading', className: 'dst-empty-copy' }, t.loading))
      } else if (view.phase === 'error') {
        body.push(h('div', { key: 'error', className: 'dst-alert', role: 'alert' }, `${t.loadError}: ${errorMessage(view.error, t)}`))
        body.push(h('button', { key: 'retry', type: 'button', className: 'dst-btn', onClick: () => { setView({ phase: 'loading', data: null, error: null }); void load() } }, t.retry))
      } else if (view.data && view.data.available === false) {
        const code = view.data.error?.code
        const detail = code === 'UNSUPPORTED_BACKEND'
          ? t.unsupportedBackend
          : code === 'IN_USE'
            ? t.inUse
            : code === 'LEGACY_TRASH'
              ? t.legacyTrash
              : (view.data.error?.message || t.unknownError)
        body.push(h('div', { key: 'unavailable', className: 'dst-alert', role: 'alert' }, detail))
      } else if (view.data) {
        const items = view.data.items || []
        if (items.length === 0) {
          body.push(h('div', { key: 'empty', className: 'dst-empty' },
            h('div', { className: 'dst-empty-title' }, t.emptyTitle),
            h('div', { className: 'dst-empty-copy' }, t.emptyCopy),
          ))
        } else {
          body.push(h('div', { key: 'toolbar', className: 'dst-toolbar' },
            h('span', { className: 'dst-count' }, fill(t.count, { count: items.length })),
            h('button', {
              type: 'button', className: 'dst-btn dst-btn--danger',
              disabled: items.every(item => item.purgeRequested) || Boolean(busyId),
              onClick: askEmpty,
            }, t.emptyTrash)))
          body.push(h('ul', { key: 'list', className: 'dst-list', 'aria-label': t.heading }, items.map(item => {
            const badge = status(item)
            const working = busyId === item.id
            const deleteBusy = item.purgeRequested || item.status === 'purging'
            return h('li', { key: item.id, className: 'dst-card' },
              h('div', { className: 'dst-card-main' },
                h('h2', { className: 'dst-card-title' }, item.title || t.titleFallback),
                h('div', { className: 'dst-meta' },
                  h('span', null, `${t.workspace}: ${item.workspaceTitle || t.noWorkspace}`),
                  h('span', null, fill(t.deletedAt, { date: dateText(item.trashedAt, lang) })),
                  h('span', null, fill(t.deleteAt, { date: dateText(item.purgeAt, lang) })),
                ),
                h('span', { className: 'dst-status', 'data-kind': badge.kind }, badge.text),
                item.error ? h('div', { className: 'dst-meta', role: 'status' }, errorMessage(item.error, t)) : null,
              ),
              h('div', { className: 'dst-card-actions' },
                h('button', {
                  type: 'button',
                  className: 'dst-btn',
                  disabled: Boolean(busyId),
                  onClick: () => { void restore(item) },
                }, working ? t.restoreWorking : t.restore),
                h('button', {
                  type: 'button',
                  className: 'dst-btn dst-btn--danger',
                  disabled: Boolean(busyId) || deleteBusy,
                  onClick: () => askDelete(item),
                }, t.deleteNow)))
          })))
        }
        if (view.error) {
          body.push(h('div', { key: 'refresh-error', className: 'dst-alert', role: 'alert' }, errorMessage(view.error, t)))
        }
        body.push(h('p', { key: 'note', className: 'dst-note' }, t.note))
      }

      const localDialog = dialog ? h('div', {
        className: 'dst-backdrop',
        onMouseDown: event => { if (event.target === event.currentTarget && !dialogBusy) closeDialog() },
      }, h('div', {
        className: 'dst-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'dst-local-confirm-title',
        'aria-describedby': 'dst-local-confirm-body',
      },
      h('h2', { id: 'dst-local-confirm-title' }, dialog.title),
      h('div', { id: 'dst-local-confirm-body' }, (dialog.body || []).map((line, index) => h('p', { key: index }, line))),
      dialogError ? h('div', { className: 'dst-alert', role: 'alert' }, errorMessage(dialogError, t)) : null,
      h('div', { className: 'dst-dialog-actions' },
        h('button', {
          ref: cancelDialogRef,
          type: 'button',
          className: 'dst-btn',
          disabled: dialogBusy,
          onClick: closeDialog,
        }, t.cancel),
        h('button', {
          type: 'button',
          className: `dst-btn ${dialog.danger ? 'dst-btn--danger' : 'dst-btn--primary'}`,
          disabled: dialogBusy,
          onClick: () => { void runDialog() },
        }, dialogBusy ? t.busy : dialog.confirmLabel),
      ))) : null

      return h('div', { className: 'dst-page' },
        h('style', null, CSS),
        h('h1', { className: 'dst-title' }, t.heading),
        h('p', { className: 'dst-intro' }, t.intro),
        h('hr', { className: 'dst-rule' }),
        ...body,
        localDialog)
    }

    function TrashGlyph({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true,
        style: { display: 'block', flex: '0 0 auto' },
      },
      h('path', { d: 'M11 12.5h14l-1.1 14.6a3 3 0 0 1-2.99 2.77h-5.82a3 3 0 0 1-2.99-2.77L11 12.5Z', fill: 'currentColor', opacity: 0.62 }),
      h('path', { d: 'M9 10.2h18M14.4 10V8.5a2 2 0 0 1 2-2h3.2a2 2 0 0 1 2 2V10', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
      h('path', { d: 'M15.4 16.2v8.2M20.6 16.2v8.2', stroke: 'var(--dsw-alias-bg-layer-1)', 'stroke-width': 1.7, 'stroke-linecap': 'round' }))
    }

    return {
      inject: ['slots', 'locale', 'contextMenus', 'workspaces'],
      apply(ctx) {
        const label = () => STR[activeLanguage(ctx)].nav
        const register = (slot, options, component) => {
          ctx.slots.inject(slot, () => ctx.slots.register({ name: slot, ...options }, component))
        }

        function OverlayContribution() {
          const lang = useActiveLanguage(ctx)
          return h(ConfirmOverlay, { lang })
        }

        function TrashSettingsContribution() {
          const lang = useActiveLanguage(ctx)
          return h(TrashPage, { lang })
        }

        function TrashNavIcon({ size = 16 }) {
          return h(TrashGlyph, { size })
        }

        register('shell.overlay', { id: 'session-trash-overlay', order: 1000 }, OverlayContribution)
        register('settings.section', { id: 'session-trash', order: 90, label }, TrashSettingsContribution)
        register('settings.section.icon', { id: 'session-trash' }, TrashNavIcon)

        ctx.effect(() => ctx.contextMenus.register({
          id: 'session-trash.move',
          target: 'session',
          order: 550,
          observe: () => [ctx.workspaces.list, ctx.locale],
          resolve: ({ sessionId, displayTitle }) => {
            const snapshot = ctx.workspaces.list.getSnapshot()
            const eligible = !snapshot.archivedSessionIds.includes(sessionId)
              && snapshot.items.some(workspace => workspace.sessionIds.includes(sessionId))
            if (!eligible) return []
            const lang = activeLanguage(ctx)
            const t = STR[lang]
            return [{
              id: 'moveToTrash',
              label: t.menuMove,
              separatorBefore: true,
              run: () => {
                overlay.openConfirm({
                  title: t.confirmMoveTitle,
                  body: [
                    fill(t.confirmMoveBody, { title: displayTitle || t.titleFallback }),
                    t.confirmMoveArchive,
                  ],
                  confirmLabel: t.continue,
                  danger: false,
                  action: async () => api('POST', {
                    action: 'move',
                    sessionId,
                    displayTitle,
                  }),
                  toast: t.movedToast,
                })
              },
            }]
          },
        }))
      },
    }

    function useActiveLanguage(ctx) {
      const [lang, setLang] = useState(() => activeLanguage(ctx))
      useEffect(() => {
        const update = () => setLang(activeLanguage(ctx))
        update()
        return ctx.locale.subscribe(update)
      }, [ctx])
      return lang
    }
  },
})
