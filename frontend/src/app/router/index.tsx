import { createBrowserRouter, Navigate } from 'react-router-dom';
import { ProtectedRoute } from '../../components/shared/ProtectedRoute';
import { PATHS } from './paths';

// Layouts
import { PublicLayout } from '../../layouts/public/PublicLayout';
import { UserLayout } from '../../layouts/user/UserLayout';
import { AdminLayout } from '../../layouts/admin/AdminLayout';
import { IntelligenceLayout } from '../../layouts/intelligence/IntelligenceLayout';

// Public Pages
import { HomePage } from '../../pages/public/HomePage';
import { PublicDisastersPage } from '../../pages/public/PublicDisastersPage';
import { PublicDisasterDetailPage } from '../../pages/public/PublicDisasterDetailPage';
import { PublicWarningsPage } from '../../pages/public/PublicWarningsPage';
import { PublicWarningDetailPage } from '../../pages/public/PublicWarningDetailPage';
import { PublicPreparednessPage } from '../../pages/public/PublicPreparednessPage';
import { PublicSheltersPage } from '../../pages/public/PublicSheltersPage';
import { SafeRoutePage } from '../../pages/public/SafeRoutePage';
import { PublicDonationPage } from '../../pages/public/PublicDonationPage';
import { PublicEmergencyDirectoryPage } from '../../pages/public/PublicEmergencyDirectoryPage';
import { PublicEducationPage } from '../../pages/public/PublicEducationPage';
import { PublicAboutPage } from '../../pages/public/PublicAboutPage';
import { LoginPage } from '../../pages/public/LoginPage';
import { RegisterPage } from '../../pages/public/RegisterPage';
import { ForgotPasswordPage } from '../../pages/public/ForgotPasswordPage';
import { ResetPasswordPage } from '../../pages/public/ResetPasswordPage';
import { NotFoundPage } from '../../pages/public/NotFoundPage';

// User Portal Pages
import { UserDashboardPage } from '../../pages/user/UserDashboardPage';
import { UserPreparednessPage } from '../../pages/user/UserPreparednessPage';
import { UserReportsPage } from '../../pages/user/UserReportsPage';
import { UserCreateReportPage } from '../../pages/user/UserCreateReportPage';
import { UserRegionsPage } from '../../pages/user/UserRegionsPage';
import { UserNotificationsPage } from '../../pages/user/UserNotificationsPage';
import { UserSettingsPage } from '../../pages/user/UserSettingsPage';

// Admin Dashboard Pages
import { AdminDashboardPage } from '../../pages/admin/AdminDashboardPage';
import { AdminUsersPage } from '../../pages/admin/AdminUsersPage';
import { AdminReportsPage } from '../../pages/admin/AdminReportsPage';
import { AdminDisastersPage } from '../../pages/admin/AdminDisastersPage';
import { AdminAlertsPage } from '../../pages/admin/AdminAlertsPage';
import { AdminSheltersPage } from '../../pages/admin/AdminSheltersPage';
import { AdminEmergencyDirectoryPage } from '../../pages/admin/AdminEmergencyDirectoryPage';
import { AdminEducationPage } from '../../pages/admin/AdminEducationPage';
import { AdminDataSourcesPage } from '../../pages/admin/AdminDataSourcesPage';
import { AdminAuditLogsPage } from '../../pages/admin/AdminAuditLogsPage';

// Intelligence Center Pages
import { IntelligenceOverviewPage } from '../../pages/intelligence/IntelligenceOverviewPage';
import { IntelligenceMapPage } from '../../pages/intelligence/IntelligenceMapPage';
import { IntelligenceRiskAnalysisPage } from '../../pages/intelligence/IntelligenceRiskAnalysisPage';
import { IntelligenceAiInsightsPage } from '../../pages/intelligence/IntelligenceAiInsightsPage';
import { IntelligenceDataSourcesPage } from '../../pages/intelligence/IntelligenceDataSourcesPage';
import { IntelligenceEventsPage } from '../../pages/intelligence/IntelligenceEventsPage';
import { IntelligenceAlertOperationsPage } from '../../pages/intelligence/IntelligenceAlertOperationsPage';

const AUTH_PATHS = new Set<string>([
  PATHS.PUBLIC.LOGIN,
  PATHS.PUBLIC.REGISTER,
  PATHS.PUBLIC.FORGOT_PASSWORD,
  PATHS.PUBLIC.RESET_PASSWORD,
]);

function resetAreaToInitialOnReload(): void {
  if (typeof window === 'undefined') return;

  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }
  window.scrollTo(0, 0);

  const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (navEntry?.type !== 'reload') return;

  const { pathname, search, hash } = window.location;
  let targetPath: string = PATHS.PUBLIC.HOME;

  if (pathname.startsWith('/user')) {
    targetPath = PATHS.USER.DASHBOARD;
  } else if (pathname.startsWith('/admin')) {
    targetPath = PATHS.ADMIN.DASHBOARD;
  } else if (pathname.startsWith('/intelligence-center')) {
    targetPath = PATHS.INTELLIGENCE.OVERVIEW;
  } else if (AUTH_PATHS.has(pathname)) {
    targetPath = pathname;
  }

  if (pathname !== targetPath || search || hash) {
    window.history.replaceState(null, '', targetPath);
  }
}

resetAreaToInitialOnReload();

export const router = createBrowserRouter([
  // Area A: Public Website
  {
    path: '/',
    element: <PublicLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'map', element: <Navigate to={PATHS.PUBLIC.DISASTERS} replace /> },
      { path: 'disasters', element: <PublicDisastersPage /> },
      { path: 'disasters/:id', element: <PublicDisasterDetailPage /> },
      { path: 'warnings', element: <PublicWarningsPage /> },
      { path: 'warnings/:id', element: <PublicWarningDetailPage /> },
      { path: 'preparedness', element: <PublicPreparednessPage /> },
      { path: 'shelters', element: <PublicSheltersPage /> },
      { path: 'donate', element: <PublicDonationPage /> },
      { path: 'emergency-directory', element: <PublicEmergencyDirectoryPage /> },
      { path: 'direktori-darurat', element: <PublicEmergencyDirectoryPage /> },
      { path: 'education', element: <PublicEducationPage /> },
      { path: 'report', element: <UserCreateReportPage /> },
      { path: 'about', element: <PublicAboutPage /> },
      { path: 'login', element: <LoginPage /> },
      { path: 'register', element: <RegisterPage /> },
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },

  // Area B: User Portal (Requires authentication)
  {
    path: '/user',
    element: (
      <ProtectedRoute requiredRoles={['user', 'admin', 'intelligence']}>
        <UserLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <UserDashboardPage /> },
      { path: 'dashboard', element: <UserDashboardPage /> },
      { path: 'siaga', element: <UserPreparednessPage /> },
      { path: 'safe-route', element: <SafeRoutePage variant="user" /> },
      { path: 'reports', element: <UserReportsPage /> },
      { path: 'reports/create', element: <UserCreateReportPage /> },
      { path: 'regions', element: <UserRegionsPage /> },
      { path: 'notifications', element: <UserNotificationsPage /> },
      { path: 'settings', element: <UserSettingsPage /> },
    ],
  },

  // Area C: Admin Dashboard (Strictly admin)
  {
    path: '/admin',
    element: (
      <ProtectedRoute requiredRoles={['admin']}>
        <AdminLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <AdminDashboardPage /> },
      { path: 'dashboard', element: <AdminDashboardPage /> },
      { path: 'users', element: <AdminUsersPage /> },
      { path: 'reports', element: <AdminReportsPage /> },
      { path: 'disasters', element: <AdminDisastersPage /> },
      { path: 'alerts', element: <AdminAlertsPage /> },
      { path: 'shelters', element: <AdminSheltersPage /> },
      { path: 'emergency-contacts', element: <AdminEmergencyDirectoryPage /> },
      { path: 'education', element: <AdminEducationPage /> },
      { path: 'data-sources', element: <AdminDataSourcesPage /> },
      { path: 'audit-logs', element: <AdminAuditLogsPage /> },
    ],
  },

  // Area D: Intelligence Center (Strictly intelligence)
  {
    path: '/intelligence-center',
    element: (
      <ProtectedRoute requiredRoles={['intelligence']}>
        <IntelligenceLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <IntelligenceOverviewPage /> },
      { path: 'overview', element: <IntelligenceOverviewPage /> },
      { path: 'map', element: <IntelligenceMapPage /> },
      { path: 'risk-analysis', element: <IntelligenceRiskAnalysisPage /> },
      { path: 'ai-insights', element: <IntelligenceAiInsightsPage /> },
      { path: 'data-sources', element: <IntelligenceDataSourcesPage /> },
      { path: 'events', element: <IntelligenceEventsPage /> },
      { path: 'alert-operations', element: <IntelligenceAlertOperationsPage /> },
    ],
  },
]);
