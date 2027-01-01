import { Navigate } from 'react-router-dom'

/** Oturum açmamış kullanıcıları login sayfasına yönlendirir */
export default function RequireAuth({ children }) {
  const token = localStorage.getItem('token')
  if (!token) return <Navigate to="/login" replace />
  return children
}
