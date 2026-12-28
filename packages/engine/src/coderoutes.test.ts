import { describe, expect, test } from 'bun:test';
import { fileShown, routesIn } from './coderoutes';

const at = (text: string, path = 'src/App.tsx') => routesIn([{ path, text }]);
const list = (text: string, path?: string) => at(text, path).routes.map((r) => r.address);

describe('addresses that live in code', () => {
  test('React Router in JSX, as Lovable writes it', () => {
    const app = `import { BrowserRouter, Routes, Route } from "react-router-dom";
import Index from "./pages/Index";
import { Pricing } from "@/pages/Pricing";
const Blog = lazy(() => import("./pages/blog/BlogIndex"));
const App = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/pricing" element={<Suspense fallback={<p>…</p>}><Pricing /></Suspense>} />
      {/* <Route path="/draft" element={<Draft />} /> */}
      <Route path="/docs" element={<DocsLayout />}>
        <Route index element={<Docs />} />
        <Route path="start" element={<Start />} />
        <Route path=":slug" element={<Doc />} />
      </Route>
      <Route element={<Protected />}>
        <Route path="/app/*" element={<Dashboard />} />
      </Route>
      <Route path="/prices" element={<Navigate to="/pricing" replace />} />
      <Route path="/blog" element={<Blog />} />
      {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
      <Route path="*" element={<NotFound />} />
    </Routes>
  </BrowserRouter>
);`;
    const r = at(app);
    expect([r.sure, r.routes.map((x) => x.address)]).toEqual([true, ['/', '/pricing', '/docs', '/docs/start', '/docs/:slug', '/app/*', '/prices', '/blog']]);
    const by = (a: string) => r.routes.find((x) => x.address === a)!;
    expect([by('/pricing').line, by('/prices').sendsTo, by('/pricing').sendsTo]).toEqual([9, '/pricing', null]);
    expect(['/docs/a', '/docs/a/b', '/app', '/app/x/y'].map((a) => Boolean(by('/docs/:slug').many!.test(a) || by('/app/*').many!.test(a)))).toEqual([true, false, true, true]);
    const files = ['src/pages/Index.tsx', 'src/pages/Pricing.tsx', 'src/pages/blog/BlogIndex.tsx', 'src/App.tsx'];
    expect(['/', '/pricing', '/blog', '/docs/start'].map((a) => fileShown(by(a), app, files))).toEqual(['src/pages/Index.tsx', 'src/pages/Pricing.tsx', 'src/pages/blog/BlogIndex.tsx', null]);
  });

  test('React Router and Vue Router as objects, with children and sent-on addresses', () => {
    expect(list(`const router = createBrowserRouter([
      { path: '/', element: <Root />, children: [
        { index: true, element: <Home /> },
        { path: 'pricing', element: <Pricing />, loader: async () => ({ a: 1 }) },
        { path: 'blog', children: [{ index: true, element: <Blog /> }, { path: ':slug', lazy: () => import('./post') }] },
        { path: '*', element: <NotFound /> },
      ] },
    ]);`)).toEqual(['/', '/pricing', '/blog', '/blog/:slug']);
    const vue = at(`const routes: RouteRecordRaw[] = [
      { path: '/', name: 'home', component: HomeView, meta: { title: 'Home' } },
      { path: '/about', component: () => import('../views/AboutView.vue') },
      { path: '/old', redirect: '/about' },
      { path: '/shop', component: Shop, children: [{ path: '', component: ShopHome }, { path: 'cart', component: Cart }] },
      { path: '/:pathMatch(.*)*', component: NotFound },
    ];\nexport default createRouter({ history: createWebHistory(), routes });`, 'src/router/index.ts');
    expect([vue.sure, vue.routes.map((r) => r.address)]).toEqual([true, ['/', '/about', '/old', '/shop', '/shop/cart']]);
    expect([vue.routes[2]!.sendsTo, fileShown(vue.routes[1]!, '', ['src/views/AboutView.vue'])]).toEqual(['/about', 'src/views/AboutView.vue']);
  });

  test('Wouter, TanStack Router and React Router’s own routes.ts', () => {
    expect(list(`<Switch><Route path="/" component={Home} /><Route path="/plans"><Plans /></Route><Route><NotFound /></Route></Switch>`)).toEqual(['/', '/plans']);
    expect(list(`export const Route = createFileRoute('/_site/blog/$slug')({ component: Post })`, 'src/routes/_site/blog/$slug.tsx')).toEqual(['/blog/$slug']);
    expect(list(`import { type RouteConfig, index, layout, prefix, route } from "@react-router/dev/routes";
export default [index("./home.tsx"), route("about", "./about.tsx"), layout("./auth/layout.tsx", [route("login", "./auth/login.tsx")]), ...prefix("news", [index("./news/home.tsx"), route(":id", "./news/one.tsx")])] satisfies RouteConfig;`, 'app/routes.ts')).toEqual(['/', '/about', '/login', '/news', '/news/:id']);
  });

  test('what can’t be read for sure says so, and an app behind a # has no addresses', () => {
    expect(at(`<Routes><Route path={ROUTES.prices} element={<Pricing />} /><Route path="/a" element={<A />} /></Routes>`)).toMatchObject({ sure: false, routes: [{ address: '/a' }] });
    expect(at(`<HashRouter><Routes><Route path="/a" element={<A />} /></Routes></HashRouter>`)).toEqual({ sure: false, routes: [] });
  });
});
