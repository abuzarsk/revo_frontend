import { Routes } from '@angular/router';
import { HomeComponent } from './home/home.component';
import { SignupComponent } from './lscomponent/signup/signup.component';
import { Dashboard } from './dashboard/dashboard';
import { DashboardWelcome } from './dashboard/dashboard-welcome';
import { Companies } from './dashboard/pages/companies/companies';
import { CompanyDetail } from './dashboard/pages/company-detail/company-detail';
import { CompanyUsers } from './dashboard/pages/company-users/company-users';
import { CompanyProducts } from './dashboard/pages/company-products/company-products';
import { Mediators } from './dashboard/pages/mediators/mediators';
import { MediatorDetail } from './dashboard/pages/mediator-detail/mediator-detail';
import { MediatorUsers } from './dashboard/pages/mediator-users/mediator-users';
import { MediatorProducts } from './dashboard/pages/mediator-products/mediator-products';
import { Users } from './dashboard/pages/users/users';
import { Brands } from './dashboard/pages/brands/brands';
import { Products } from './dashboard/pages/products/products';
import { ProductDetails } from './dashboard/pages/product-details/product-details';
import { Submission } from './dashboard/pages/submission/submission';
import { guestGuard } from './guards/guest.guard';
import { authGuard } from './guards/auth.guard';
import { Usercompanies } from './dashboard/pages/usercompanies/usercompanies';
import { BankUpi } from './dashboard/pages/bank-upi/bank-upi';
import { OrderHistory } from './dashboard/pages/order-history/order-history';
import { CompanySubmissions } from './dashboard/pages/company-submissions/company-submissions';
import { CompanyRefunds } from './dashboard/pages/company-refunds/company-refunds';
import { CompanyCampaigns } from './dashboard/pages/company-campaigns/company-campaigns';
import { CompanyAnalytics } from './dashboard/pages/company-analytics/company-analytics';
import { AdminAnalytics } from './dashboard/pages/admin-analytics/admin-analytics';
import { MediatorAnalytics } from './dashboard/pages/mediator-analytics/mediator-analytics';
import { CompanyProfile } from './dashboard/pages/company-profile/company-profile';
import { CompanyProductHistory } from './dashboard/pages/company-product-history/company-product-history';
import { ConnectedUsers } from './dashboard/pages/connected-users/connected-users';
import { UserDetail } from './dashboard/pages/user-detail/user-detail';
import { BuilderPageComponent } from './forms/builder-page.component';
import { PreviewPageComponent } from './forms/preview-page.component';
import { FormLoadingPageComponent } from './dashboard/pages/form-loading/form-loading';
import { Notifications } from './dashboard/pages/notifications/notifications';
import { Messages } from './dashboard/pages/messages/messages';
import { MySubmissions } from './dashboard/pages/my-submissions/my-submissions';

export const routes: Routes = [
  { path: 'home', component: HomeComponent, canActivate: [guestGuard] },
  { path: 'login', component: HomeComponent, canActivate: [guestGuard] },
  { path: 'signup/:type', component: SignupComponent, canActivate: [guestGuard] } ,
  { path: 'dashboard', redirectTo: '', pathMatch: 'full',  canActivate: [authGuard] } ,
  {
    path: '',
    component: Dashboard,
    canActivate: [authGuard],
    children: [
      { path: '', component: DashboardWelcome },
      { path: 'companies', component: Companies },
      { path: 'companies/:id/users', component: CompanyUsers },
      { path: 'companies/:id/products/:productId', component: CompanyProductHistory },
      { path: 'companies/:id/products', component: CompanyProducts },
      { path: 'companies/:id', component: CompanyDetail },
      { path: 'company-profile', component: CompanyProfile },
      { path: 'connected-users', component: ConnectedUsers },
      { path: 'connected-users/:id', component: UserDetail },
      { path: 'mediators', component: Mediators },
      { path: 'mediators/:id/users', component: MediatorUsers },
      { path: 'mediators/:id/products', component: MediatorProducts },
      { path: 'mediators/:id', component: MediatorDetail },
      { path: 'users', component: Users },
      { path: 'brands', component: Brands },
      { path: 'products', component: Products },
      { path: 'products/:id', component: ProductDetails },
      { path: 'products/:id/promoted/:promote_id', component: ProductDetails },
      
      { path: 'usercompanies', component: Usercompanies },
      { path: 'bank-upi', component: BankUpi },
      { path: 'order-history', component: OrderHistory },
      { path: 'my-submissions', component: MySubmissions },
      { path: 'my-submissions/:id', component: MySubmissions },
      { path: 'notifications', component: Notifications },
      { path: 'messages', component: Messages },
      { path: 'submissions', component: CompanySubmissions },
      { path: 'submissions/:id', component: CompanySubmissions },
      { path: 'refunds', component: CompanyRefunds },
      { path: 'campaigns', component: CompanyCampaigns },
      { path: 'analytics', component: CompanyAnalytics },
      { path: 'analytics-reports', component: AdminAnalytics },
      { path: 'partner-analytics', component: MediatorAnalytics },
      { path: 'builder/:id', component: BuilderPageComponent },
    ],

  },
  { path: 'preview/:id', component: PreviewPageComponent },
  { path: 'form/:id', component: FormLoadingPageComponent},
  { path: 'refundform/:id', component: FormLoadingPageComponent },
  { path: 'submission/:id', component: Submission },
];
