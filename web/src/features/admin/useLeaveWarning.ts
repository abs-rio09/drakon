import { useEffect } from 'react'

// While a form has unsaved changes, reloading or closing the tab asks the
// browser's own "Leave site? Changes you made may not be saved." (The
// app's links cannot be stopped this way: that needs react-router's data
// mode, which DRAKON does not use.)
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])
}
