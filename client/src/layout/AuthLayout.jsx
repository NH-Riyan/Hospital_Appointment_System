import React from 'react'
import { Outlet } from 'react-router'

const AuthLayout = () => {
  return (
    <div className='min-h-screen bg-slate-50'>
         <Outlet ></Outlet>
    </div>
  )
}

export default AuthLayout
