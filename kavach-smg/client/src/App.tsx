import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminRoutes from './admin/AdminRoutes';
import CheckingRoutes from './checking/CheckingRoutes';
import FieldRoutes from './field/FieldRoutes';
import { AuthProvider, useAuth } from './shared/auth';
import { Login } from './shared/Login';
import { RoleGuard } from './shared/RoleGuard';

function HomeRedirect() {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={`/${user.role}`} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/admin/*"
            element={
              <RoleGuard roles={['admin']}>
                <AdminRoutes />
              </RoleGuard>
            }
          />
          <Route
            path="/field/*"
            element={
              <RoleGuard roles={['field']}>
                <FieldRoutes />
              </RoleGuard>
            }
          />
          <Route
            path="/checking/*"
            element={
              <RoleGuard roles={['checking']}>
                <CheckingRoutes />
              </RoleGuard>
            }
          />
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
