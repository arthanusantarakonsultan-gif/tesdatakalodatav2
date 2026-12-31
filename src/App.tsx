import { AppShell } from './components/layout/AppShell';
import { SaveToCollectionModal } from './components/modals/SaveToCollectionModal';
import { ToastContainer } from './components/ui/Toast';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { KontenTrendingPage } from './pages/KontenTrendingPage';
import { ProdukTrendingPage } from './pages/ProdukTrendingPage';
import { KeywordVolumePage } from './pages/KeywordVolumePage';
import { ProdukViewPage } from './pages/ProdukViewPage';
import { TikTokToolsPage } from './pages/TikTokToolsPage';
import { KoleksiTersimpanPage } from './pages/KoleksiTersimpanPage';
import { RiwayatPage } from './pages/RiwayatPage';
import { RequestLayananPage } from './pages/RequestLayananPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

function WorkspaceRouter() {
  const {
    route,
    navigate,
    theme,
    toggleTheme,
    sessionUser,
    syncStatus,
    refreshWorkspace,
    settings,
    content,
    products,
    keywords,
    hasMoreContent,
    hasMoreProducts,
    hasMoreKeywords,
    loadingMoreContent,
    loadingMoreProducts,
    loadingMoreKeywords,
    loadMoreContent,
    loadMoreProducts,
    loadMoreKeywords,
    syncedCategories,
    rootCategoryNames,
    subcategoriesMap,
    collections,
    savedItems,
    savedIds,
    history,
    requests,
    logout,
    toggleSaveQuick,
    createCollectionFolder,
    deleteCollectionFolder,
    removeSaved,
    deleteHistoryEntry,
    clearAllHistory,
    submitServiceRequest,
    toasts,
    notify,
    dismissToast,
  } = useWorkspace();

  if (route === 'beranda') {
    return (
      <>
        <LandingPage theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  if (route === 'login') {
    return (
      <>
        <LoginPage theme={theme} onToggleTheme={toggleTheme} onNavigate={navigate} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <>
      <AppShell
        route={route}
        onNavigate={navigate}
        theme={theme}
        onToggleTheme={toggleTheme}
        savedCount={savedItems.length}
        activeKeyLabel={sessionUser?.keyMasked || 'Tamu'}
        userName={sessionUser?.name || 'LarisData User'}
        userPlan={sessionUser?.role === 'admin' ? 'Admin' : sessionUser?.plan || 'Member'}
        isAdmin={sessionUser?.role === 'admin'}
        daysLeft={sessionUser?.daysLeft ?? null}
        announcement={settings.announcement}
        syncStatus={syncStatus}
        onRefresh={() => void refreshWorkspace()}
        onLogout={() => void logout()}
      >
        {route === 'konten-trending' && (
          <KontenTrendingPage
            items={content}
            categories={rootCategoryNames}
            categoryNodes={syncedCategories}
            subcategoriesMap={subcategoriesMap}
            savedIds={savedIds}
            isAdmin={sessionUser?.role === 'admin'}
            hasMoreCloud={hasMoreContent}
            loadingMoreCloud={loadingMoreContent}
            onLoadMoreCloud={() => void loadMoreContent()}
            onToggleSave={(item) => void toggleSaveQuick(item)}
            onNotify={notify}
            onNavigate={navigate}
          />
        )}
        {route === 'produk-trending' && (
          <ProdukTrendingPage
            items={products}
            categories={rootCategoryNames}
            categoryNodes={syncedCategories}
            subcategoriesMap={subcategoriesMap}
            savedIds={savedIds}
            isAdmin={sessionUser?.role === 'admin'}
            hasMoreCloud={hasMoreProducts}
            loadingMoreCloud={loadingMoreProducts}
            onLoadMoreCloud={() => void loadMoreProducts()}
            onToggleSave={(item) => void toggleSaveQuick(item)}
            onNotify={notify}
            onNavigate={navigate}
          />
        )}
        {route === 'keyword-volume' && (
          <KeywordVolumePage
            items={keywords}
            categories={rootCategoryNames}
            categoryNodes={syncedCategories}
            subcategoriesMap={subcategoriesMap}
            savedIds={savedIds}
            hasMoreCloud={hasMoreKeywords}
            loadingMoreCloud={loadingMoreKeywords}
            onLoadMoreCloud={() => void loadMoreKeywords()}
            onToggleSave={(item) => void toggleSaveQuick(item)}
            onNotify={notify}
          />
        )}
        {route === 'produk-view' && (
          <ProdukViewPage
            savedIds={savedIds}
            onToggleSave={(item) => void toggleSaveQuick(item)}
            onNotify={notify}
          />
        )}
        {route === 'tiktok-tools' && <TikTokToolsPage onNotify={notify} />}
        {route === 'koleksi' && (
          <KoleksiTersimpanPage
            items={savedItems}
            collections={collections}
            onCreateCollection={createCollectionFolder}
            onDeleteCollection={deleteCollectionFolder}
            onRemove={(id) => void removeSaved(id)}
            onNavigate={navigate}
            onNotify={notify}
          />
        )}
        {route === 'riwayat' && (
          <RiwayatPage
            items={history}
            onNavigate={navigate}
            onDelete={(id) => void deleteHistoryEntry(id)}
            onClearAll={() => void clearAllHistory()}
          />
        )}
        {route === 'request-layanan' && (
          <RequestLayananPage
            requests={requests}
            dailyLimit={settings.dailyRequestLimit}
            onCreateRequest={submitServiceRequest}
          />
        )}
        {route === 'admin' && sessionUser?.role === 'admin' && <AdminDashboardPage />}
      </AppShell>
      <SaveToCollectionModal />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <WorkspaceRouter />
    </WorkspaceProvider>
  );
}
