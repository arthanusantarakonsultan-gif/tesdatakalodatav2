import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import { api, setMediaToken, setUnauthorizedHandler } from '../lib/api';
import {
  buildSubcategoriesMap,
  buildSyncedCategoryNodes,
  getRootCategories,
} from '../lib/categories';
import { auth, getFreshIdToken, signOutFirebase } from '../lib/firebase';
import type {
  AppSettings,
  AuthSessionUser,
  CategoryNode,
  ClientKeyRecord,
  CollectionFolder,
  ContentItem,
  HistoryItem,
  ImportHistoryRecord,
  ImportSection,
  KeywordItem,
  ProductItem,
  RouteId,
  SavedItem,
  ServiceRequestItem,
  SyncEventPayload,
  ThemeMode,
  ToastMessage,
} from '../types';

const PAGE_SIZE = 60;
const DEFAULT_SETTINGS: AppSettings = {
  dailyRequestLimit: 20,
  announcement: '',
  maintenanceNote: '',
};

export interface WorkspaceContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  route: RouteId;
  navigate: (r: RouteId) => void;
  authReady: boolean;
  firebaseUser: User | null;
  sessionUser: AuthSessionUser | null;
  isAuthed: boolean;
  isAdmin: boolean;
  needsMemberKey: boolean;
  sessionNotice: string;
  setSessionNotice: (msg: string) => void;
  content: ContentItem[];
  products: ProductItem[];
  keywords: KeywordItem[];
  categories: CategoryNode[];
  collections: CollectionFolder[];
  savedItems: SavedItem[];
  history: HistoryItem[];
  requests: ServiceRequestItem[];
  adminClients: ClientKeyRecord[];
  importHistory: ImportHistoryRecord[];
  settings: AppSettings;
  syncStatus: 'idle' | 'live' | 'syncing';
  syncVersion: number;
  catalogTick: number;
  catalogCounts: { content: number; products: number; keywords: number; categories: number } | null;
  syncedCategories: CategoryNode[];
  rootCategoryNames: string[];
  subcategoriesMap: Record<string, string[]>;
  savedIds: Set<string>;
  selectedProduct: ProductItem | null;
  setSelectedProduct: (item: ProductItem | null) => void;
  saveModalTarget: SavedItem | null;
  openSaveModal: (item: SavedItem) => void;
  closeSaveModal: () => void;
  saveItemToFolder: (item: SavedItem, collectionId: string) => Promise<void>;
  hasMoreContent: boolean;
  hasMoreProducts: boolean;
  hasMoreKeywords: boolean;
  loadingMoreContent: boolean;
  loadingMoreProducts: boolean;
  loadingMoreKeywords: boolean;
  loadMoreContent: () => Promise<void>;
  loadMoreProducts: () => Promise<void>;
  loadMoreKeywords: () => Promise<void>;
  refreshCatalog: (section?: ImportSection) => Promise<void>;
  refreshCatalogCounts: () => Promise<void>;
  refreshImportHistory: () => Promise<void>;
  refreshAdminClients: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  syncAfterLogin: (redirectRoute?: RouteId) => Promise<void>;
  logout: () => Promise<void>;
  createCollectionFolder: (name: string, description?: string) => Promise<CollectionFolder | null>;
  deleteCollectionFolder: (id: string) => Promise<void>;
  toggleSaveItem: (item: SavedItem) => Promise<void>;
  toggleSaveQuick: (item: SavedItem) => Promise<void>;
  removeSavedItem: (id: string) => Promise<void>;
  removeSaved: (id: string) => Promise<void>;
  addHistory: (entry: HistoryItem) => Promise<void>;
  logAnalysisHistory: (entry: Omit<HistoryItem, 'id' | 'time'>) => Promise<void>;
  removeHistoryItem: (id: string) => Promise<void>;
  deleteHistoryEntry: (id: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  submitServiceRequest: (payload: {
    title: string;
    service: string;
    priority: 'Normal' | 'Prioritas' | 'Urgent';
    notes?: string;
  }) => Promise<boolean>;
  toasts: ToastMessage[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    return window.localStorage.getItem('larisdata_theme') === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [route, setRoute] = useState<RouteId>('beranda');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [needsMemberKey, setNeedsMemberKey] = useState(false);
  const [sessionNotice, setSessionNotice] = useState('');

  const [content, setContent] = useState<ContentItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [categories, setCategories] = useState<CategoryNode[]>([]);
  const [collections, setCollections] = useState<CollectionFolder[]>([]);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [requests, setRequests] = useState<ServiceRequestItem[]>([]);
  const [adminClients, setAdminClients] = useState<ClientKeyRecord[]>([]);
  const [importHistory, setImportHistory] = useState<ImportHistoryRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'live' | 'syncing'>('idle');
  const [syncVersion, setSyncVersion] = useState(1);
  const [catalogTick, setCatalogTick] = useState(0);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);
  const [saveModalTarget, setSaveModalTarget] = useState<SavedItem | null>(null);
  const [catalogCounts, setCatalogCounts] = useState<{
    content: number;
    products: number;
    keywords: number;
    categories: number;
  } | null>(null);

  const [hasMoreContent, setHasMoreContent] = useState(false);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [hasMoreKeywords, setHasMoreKeywords] = useState(false);
  const [loadingMoreContent, setLoadingMoreContent] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [loadingMoreKeywords, setLoadingMoreKeywords] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const isAdmin = sessionUser?.role === 'admin';
  const isAuthed = Boolean(sessionUser && !needsMemberKey);
  const routeRef = useRef<RouteId>(route);
  routeRef.current = route;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.setAttribute('data-theme', theme);
    root.style.colorScheme = theme;
    try {
      window.localStorage.setItem('larisdata_theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'default') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-4), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const clearProtectedState = useCallback(() => {
    setSessionUser(null);
    setContent([]);
    setProducts([]);
    setKeywords([]);
    setCategories([]);
    setCollections([]);
    setSavedItems([]);
    setHistory([]);
    setRequests([]);
    setAdminClients([]);
    setImportHistory([]);
    setCatalogCounts(null);
    setHasMoreContent(false);
    setHasMoreProducts(false);
    setHasMoreKeywords(false);
    setSyncStatus('idle');
    setSelectedProduct(null);
    setSaveModalTarget(null);
  }, []);

  const refreshCatalogCounts = useCallback(async () => {
    try {
      const res = await api.getCatalogSummary(isAdmin);
      setCatalogCounts(res.counts);
      setCategories(res.categories);
    } catch {
      // silent
    }
  }, [isAdmin]);

  const refreshCatalog = useCallback(
    async (section?: ImportSection) => {
      try {
        const incDraft = isAdmin;
        if (!section || section === 'content') {
          const c = await api.getContentPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft });
          setContent(c.items);
          setHasMoreContent(c.hasMore);
        }
        if (!section || section === 'products') {
          const p = await api.getProductsPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft });
          setProducts(p.items);
          setHasMoreProducts(p.hasMore);
        }
        if (!section || section === 'keywords') {
          const k = await api.getKeywordsPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft });
          setKeywords(k.items);
          setHasMoreKeywords(k.hasMore);
        }
        setCatalogTick((t) => t + 1);
      } catch {
        // silent background refresh error
      }
    },
    [isAdmin]
  );

  const loadMoreContent = useCallback(async () => {
    if (loadingMoreContent || !hasMoreContent) return;
    setLoadingMoreContent(true);
    try {
      const res = await api.getContentPage({ limit: PAGE_SIZE, offset: content.length, includeDrafts: isAdmin });
      setContent((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setHasMoreContent(res.hasMore);
    } finally {
      setLoadingMoreContent(false);
    }
  }, [content.length, hasMoreContent, isAdmin, loadingMoreContent]);

  const loadMoreProducts = useCallback(async () => {
    if (loadingMoreProducts || !hasMoreProducts) return;
    setLoadingMoreProducts(true);
    try {
      const res = await api.getProductsPage({ limit: PAGE_SIZE, offset: products.length, includeDrafts: isAdmin });
      setProducts((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setHasMoreProducts(res.hasMore);
    } finally {
      setLoadingMoreProducts(false);
    }
  }, [hasMoreProducts, isAdmin, loadingMoreProducts, products.length]);

  const loadMoreKeywords = useCallback(async () => {
    if (loadingMoreKeywords || !hasMoreKeywords) return;
    setLoadingMoreKeywords(true);
    try {
      const res = await api.getKeywordsPage({ limit: PAGE_SIZE, offset: keywords.length, includeDrafts: isAdmin });
      setKeywords((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        return [...prev, ...res.items.filter((i) => !seen.has(i.id))];
      });
      setHasMoreKeywords(res.hasMore);
    } finally {
      setLoadingMoreKeywords(false);
    }
  }, [hasMoreKeywords, isAdmin, keywords.length, loadingMoreKeywords]);

  const refreshImportHistory = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await api.getImportBatchesSql(40);
      setImportHistory(res.batches);
    } catch {
      // silent
    }
  }, [isAdmin]);

  const refreshAdminClients = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const res = await api.listAdminClients();
      setAdminClients(res.clients);
    } catch {
      // silent
    }
  }, [isAdmin]);

  const refreshWorkspace = useCallback(async () => {
    setSyncStatus('syncing');
    try {
      const ws = await api.getWorkspaceData();
      setSessionUser(ws.user);
      setSettings(ws.settings);
      setSyncVersion(ws.syncVersion);
      setCategories(ws.categories);
      setCollections(ws.collections);
      setSavedItems(ws.savedItems);
      setHistory(ws.history);
      setRequests(ws.requests);
      if (ws.user.role === 'admin') {
        void Promise.all([
          api.listAdminClients().then((r) => setAdminClients(r.clients)).catch(() => {}),
          api.getImportBatchesSql(40).then((r) => setImportHistory(r.batches)).catch(() => {}),
        ]);
      }
      setSyncStatus('live');
    } catch {
      setSyncStatus('idle');
    }
  }, []);

  const syncAfterLogin = useCallback(
    async (redirectRoute?: RouteId) => {
      const token = await getFreshIdToken(true);
      setMediaToken(token);
      const sess = await api.getSession();
      if (sess.needsKey) {
        setNeedsMemberKey(true);
        setSessionUser(null);
        setSessionNotice(sess.reason || '');
        return;
      }
      setNeedsMemberKey(false);
      setSessionNotice('');
      if (auth.currentUser?.uid) {
        lastSyncedUidRef.current = auth.currentUser.uid;
      }
      setSessionUser(sess.user);
      setSettings(sess.settings);
      setSyncVersion(sess.syncVersion);

      const incDraft = sess.user.role === 'admin';
      const [ws, sum, cPage, pPage, kPage] = await Promise.all([
        api.getWorkspaceData(),
        api.getCatalogSummary(incDraft),
        api.getContentPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft }),
        api.getProductsPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft }),
        api.getKeywordsPage({ limit: PAGE_SIZE, offset: 0, includeDrafts: incDraft }),
      ]);
      setCategories(sum.categories);
      setCatalogCounts(sum.counts);
      setCollections(ws.collections);
      setSavedItems(ws.savedItems);
      setHistory(ws.history);
      setRequests(ws.requests);
      setContent(cPage.items);
      setHasMoreContent(cPage.hasMore);
      setProducts(pPage.items);
      setHasMoreProducts(pPage.hasMore);
      setKeywords(kPage.items);
      setHasMoreKeywords(kPage.hasMore);
      setCatalogTick((t) => t + 1);
      setSyncStatus('live');

      if (sess.user.role === 'admin') {
        const [cliRes, histRes] = await Promise.all([
          api.listAdminClients().catch(() => ({ clients: [] as ClientKeyRecord[] })),
          api.getImportBatchesSql(40).catch(() => ({ batches: [] as ImportHistoryRecord[] })),
        ]);
        setAdminClients(cliRes.clients);
        setImportHistory(histRes.batches);
      }

      if (redirectRoute) {
        navigate(redirectRoute);
      }
    },
    [navigate]
  );

  // Global unauthorized callback
  useEffect(() => {
    setUnauthorizedHandler((reason) => {
      if (routeRef.current !== 'beranda' && routeRef.current !== 'login') {
        setSessionNotice(reason || 'Sesi Anda telah berakhir. Silakan masuk kembali.');
        setNeedsMemberKey(true);
        clearProtectedState();
        navigate('login');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [clearProtectedState, navigate]);

  // Listen to Firebase ID token lifecycle (keeps media proxy & SSE tokens fresh past 1h)
  const lastSyncedUidRef = useRef<string | null>(null);
  useEffect(() => {
    const unsub = onIdTokenChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (!fbUser) {
        lastSyncedUidRef.current = null;
        setMediaToken(null);
        setNeedsMemberKey(false);
        clearProtectedState();
        setAuthReady(true);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        setMediaToken(token);
        // Only run initial session bootstrap once per UID (subsequent token refreshes just update inMemoryMediaToken)
        if (lastSyncedUidRef.current === fbUser.uid) {
          setAuthReady(true);
          return;
        }
        const sess = await api.getSession();
        if (sess.needsKey) {
          setNeedsMemberKey(true);
          setSessionUser(null);
          if (routeRef.current !== 'login') {
            setSessionNotice(sess.reason || '');
          }
        } else {
          lastSyncedUidRef.current = fbUser.uid;
          await syncAfterLogin(
            routeRef.current === 'login'
              ? sess.user.role === 'admin'
                ? 'admin'
                : 'konten-trending'
              : undefined
          );
        }
      } catch {
        setNeedsMemberKey(true);
        setSessionUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [clearProtectedState, syncAfterLogin]);

  // Real-time SSE sync stream
  useEffect(() => {
    if (!isAuthed || !firebaseUser) return;
    let closed = false;
    let es: EventSource | null = null;

    void firebaseUser.getIdToken().then((token) => {
      if (closed || !token) return;
      setMediaToken(token);
      es = new EventSource(`/api/sync/stream?token=${encodeURIComponent(token)}`);
      es.onopen = () => {
        if (!closed) setSyncStatus('live');
      };
      es.onerror = () => {
        if (!closed) setSyncStatus('idle');
      };
      es.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data) as SyncEventPayload;
          if (typeof payload.syncVersion === 'number') {
            setSyncVersion((prev) => Math.max(prev, payload.syncVersion!));
          }
          if (payload.type === 'session_invalidated' && !isAdmin) {
            void api.getSession().then((sess) => {
              if (sess.needsKey) {
                setSessionNotice(sess.reason || payload.reason || 'Akses Secret Key dihentikan.');
                setNeedsMemberKey(true);
                clearProtectedState();
                navigate('login');
              }
            }).catch(() => {});
          } else if (payload.type === 'catalog_updated') {
            const sec =
              payload.scope === 'content' || payload.scope === 'products' || payload.scope === 'keywords'
                ? payload.scope
                : undefined;
            void refreshCatalog(sec);
            void refreshCatalogCounts();
          } else if (payload.type === 'categories_updated') {
            void refreshCatalogCounts();
          } else if (payload.type === 'request_updated') {
            void refreshWorkspace();
          } else if (payload.type === 'admin_updated') {
            void refreshWorkspace();
            setCatalogTick((t) => t + 1);
          }
        } catch {
          // ignore malformed SSE frame
        }
      };
    });

    return () => {
      closed = true;
      es?.close();
    };
  }, [clearProtectedState, firebaseUser, isAdmin, isAuthed, navigate, refreshCatalog, refreshCatalogCounts, refreshWorkspace]);

  const logout = useCallback(async () => {
    await signOutFirebase().catch(() => {});
    setMediaToken(null);
    setNeedsMemberKey(false);
    setSessionNotice('');
    clearProtectedState();
    navigate('beranda');
    notify('Berhasil keluar dari sesi.', 'default');
  }, [clearProtectedState, navigate, notify]);

  const createCollectionFolder = useCallback(async (name: string, description = '') => {
    try {
      const res = await api.createCollection({ name, description });
      setCollections((prev) => [res.folder, ...prev]);
      notify(`Koleksi "${res.folder.name}" dibuat`, 'success');
      return res.folder;
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membuat koleksi', 'error');
      return null;
    }
  }, [notify]);

  const deleteCollectionFolder = useCallback(async (id: string) => {
    try {
      await api.deleteCollection(id);
      setCollections((prev) => prev.filter((c) => c.id !== id));
      setSavedItems((prev) =>
        prev.map((item) => (item.collectionId === id ? { ...item, collectionId: undefined } : item))
      );
      notify('Folder koleksi dihapus', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus koleksi', 'error');
    }
  }, [notify]);

  const toggleSaveItem = useCallback(async (item: SavedItem) => {
    try {
      const res = await api.toggleSavedItem(item);
      setSavedItems(res.savedItems);
      notify('Koleksi tersimpan diperbarui', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui item tersimpan', 'error');
    }
  }, [notify]);

  const removeSavedItem = useCallback(async (id: string) => {
    try {
      const res = await api.deleteSavedItem(id);
      setSavedItems(res.savedItems);
      notify('Item dihapus dari tersimpan', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus item', 'error');
    }
  }, [notify]);

  const addHistory = useCallback(async (entry: HistoryItem) => {
    try {
      const res = await api.addHistory(entry);
      setHistory(res.history);
    } catch {
      // non-fatal
    }
  }, []);

  const removeHistoryItem = useCallback(async (id: string) => {
    try {
      const res = await api.deleteHistoryItem(id);
      setHistory(res.history);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menghapus riwayat', 'error');
    }
  }, [notify]);

  const clearAllHistory = useCallback(async () => {
    try {
      await api.clearHistory();
      setHistory([]);
      notify('Riwayat dibersihkan', 'default');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal membersihkan riwayat', 'error');
    }
  }, [notify]);

  const openSaveModal = useCallback((item: SavedItem) => {
    setSaveModalTarget(item);
  }, []);

  const closeSaveModal = useCallback(() => {
    setSaveModalTarget(null);
  }, []);

  const saveItemToFolder = useCallback(async (item: SavedItem, collectionId: string) => {
    try {
      const res = await api.saveItemToCollection({ ...item, collectionId });
      setSavedItems(res.savedItems);
      setSaveModalTarget(null);
      notify('Item disimpan ke folder koleksi', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan item ke koleksi', 'error');
    }
  }, [notify]);

  const toggleSaveQuick = useCallback(async (item: SavedItem) => {
    const exists = savedItems.some((s) => s.id === item.id);
    if (exists) {
      await removeSavedItem(item.id);
    } else {
      setSaveModalTarget(item);
    }
  }, [removeSavedItem, savedItems]);

  const logAnalysisHistory = useCallback(async (entry: Omit<HistoryItem, 'id' | 'time'>) => {
    const fullEntry: HistoryItem = {
      ...entry,
      id: `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      time: new Date().toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        dateStyle: 'medium',
        timeStyle: 'short',
      }),
    };
    await addHistory(fullEntry);
  }, [addHistory]);

  const submitServiceRequest = useCallback(
    async (payload: {
      title: string;
      service: string;
      priority: 'Normal' | 'Prioritas' | 'Urgent';
      notes?: string;
    }) => {
      try {
        const res = await api.createServiceRequest(payload);
        setRequests((prev) => [res.request, ...prev]);
        notify('Request layanan berhasil dikirim', 'success');
        return true;
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Gagal mengirim request', 'error');
        return false;
      }
    },
    [notify]
  );

  const syncedCategories = useMemo(
    () => buildSyncedCategoryNodes(categories, [...content, ...products, ...keywords]),
    [categories, content, products, keywords]
  );

  const rootCategoryNames = useMemo(
    () => getRootCategories(syncedCategories, false).map((n) => n.name),
    [syncedCategories]
  );

  const subcategoriesMap = useMemo(
    () => buildSubcategoriesMap(syncedCategories, false),
    [syncedCategories]
  );

  const savedIds = useMemo(
    () => new Set(savedItems.map((i) => i.id)),
    [savedItems]
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      theme,
      toggleTheme,
      route,
      navigate,
      authReady,
      firebaseUser,
      sessionUser,
      isAuthed,
      isAdmin,
      needsMemberKey,
      sessionNotice,
      setSessionNotice,
      content,
      products,
      keywords,
      categories,
      collections,
      savedItems,
      history,
      requests,
      adminClients,
      importHistory,
      settings,
      syncStatus,
      syncVersion,
      catalogTick,
      catalogCounts,
      syncedCategories,
      rootCategoryNames,
      subcategoriesMap,
      savedIds,
      selectedProduct,
      setSelectedProduct,
      saveModalTarget,
      openSaveModal,
      closeSaveModal,
      saveItemToFolder,
      hasMoreContent,
      hasMoreProducts,
      hasMoreKeywords,
      loadingMoreContent,
      loadingMoreProducts,
      loadingMoreKeywords,
      loadMoreContent,
      loadMoreProducts,
      loadMoreKeywords,
      refreshCatalog,
      refreshCatalogCounts,
      refreshImportHistory,
      refreshAdminClients,
      refreshWorkspace,
      syncAfterLogin,
      logout,
      createCollectionFolder,
      deleteCollectionFolder,
      toggleSaveItem,
      toggleSaveQuick,
      removeSavedItem,
      removeSaved: removeSavedItem,
      addHistory,
      logAnalysisHistory,
      removeHistoryItem,
      deleteHistoryEntry: removeHistoryItem,
      clearAllHistory,
      submitServiceRequest,
      toasts,
      notify,
      dismissToast,
    }),
    [
      theme,
      toggleTheme,
      route,
      navigate,
      authReady,
      firebaseUser,
      sessionUser,
      isAuthed,
      isAdmin,
      needsMemberKey,
      sessionNotice,
      content,
      products,
      keywords,
      categories,
      collections,
      savedItems,
      history,
      requests,
      adminClients,
      importHistory,
      settings,
      syncStatus,
      syncVersion,
      catalogTick,
      catalogCounts,
      syncedCategories,
      rootCategoryNames,
      subcategoriesMap,
      savedIds,
      selectedProduct,
      saveModalTarget,
      openSaveModal,
      closeSaveModal,
      saveItemToFolder,
      hasMoreContent,
      hasMoreProducts,
      hasMoreKeywords,
      loadingMoreContent,
      loadingMoreProducts,
      loadingMoreKeywords,
      loadMoreContent,
      loadMoreProducts,
      loadMoreKeywords,
      refreshCatalog,
      refreshCatalogCounts,
      refreshImportHistory,
      refreshAdminClients,
      refreshWorkspace,
      syncAfterLogin,
      logout,
      createCollectionFolder,
      deleteCollectionFolder,
      toggleSaveItem,
      toggleSaveQuick,
      removeSavedItem,
      addHistory,
      logAnalysisHistory,
      removeHistoryItem,
      clearAllHistory,
      submitServiceRequest,
      toasts,
      notify,
      dismissToast,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
