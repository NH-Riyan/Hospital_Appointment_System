import { Outlet, ScrollRestoration } from 'react-router'

const AuthLayout = () => {
  return (
    <div className='min-h-screen bg-slate-50'>
         <Outlet ></Outlet>
         <ScrollRestoration />
    </div>
  )
}

export default AuthLayout
