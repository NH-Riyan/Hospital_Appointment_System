import React, { useContext } from 'react'
import { AuthContext } from '../../Context/AuthContext'
import { Navigate, useLocation } from 'react-router'
import { Spinner, useAccountGate } from './AccountGuard'

const PrivtateRoutes = ({children}) => {
  const location = useLocation()
  const { user, loading } = useContext(AuthContext)
  const gate = useAccountGate()

  if (loading) return <Spinner />
  if (!user) return <Navigate state={location.pathname} to="/auth/login"></Navigate>
  if (gate) return gate

  return children
}

export default PrivtateRoutes
