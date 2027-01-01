# Yalnız iPhone simülatörü denemesi (bu dal main'e girmez): sahte mağaza, misafir oturum, Mac'ten komut dinleyen sürücü.
import json, sys
def oku(p): return open(p, encoding='utf-8', newline='').read().replace('\r\n', '\n')
def yaz(p, s): open(p, 'w', encoding='utf-8', newline='').write(s)
def degis(p, *ciftler):
    s = oku(p)
    for a, b in ciftler:
        assert s.count(a) == 1, (p, s.count(a), a)
        s = s.replace(a, b)
    yaz(p, s)
degis('src/context/PremiumContext.tsx',
  ("const supported = Boolean(apiKey && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient);", "const supported = true;"),
  ("(supported ? 'loading' : 'preview')", "('ready')"),
  ("useState<boolean>()", "useState<boolean | undefined>(true)"),
  ("    if (!supported) return;\n    let disposed", "    (globalThis as any).sahteMagaza = { setActive, setStatus, setMembership, setForSale };\n    if (supported) return;\n    let disposed"),
  ("    await connectStore();\n    return subscriptionPlans", "    await new Promise((done) => { setTimeout(done, 700); });\n    if (supported) return [['aylik','P1M','₺79,99','₺79,99','Aylık',79.99],['yillik','P1Y','₺599,99','₺50,00','Yıllık',599.99]].map(([identifier, subscriptionPeriod, priceString, pricePerMonthString, title, price]) => ({ identifier, product: { identifier, title, subscriptionPeriod, priceString, pricePerMonthString, price, currencyCode: 'TRY' } })) as never;\n    return subscriptionPlans"),
  ("      return await runTransaction(async", "      if (supported) { setActive(true); return true; }\n      return await runTransaction(async"),
  ("trialsOf(plans).catch(() => ({}))", "Promise.resolve(((globalThis as any).denemeYok ? {} : Object.fromEntries(plans.map((plan) => [plan.identifier, 14]))) as Record<string, number>)"))
degis('src/context/AuthContext.tsx', ("if (session?.mode === 'guest') {", "if (Date.now() > 0) {"))
degis('src/components/IntroGate.tsx', ("  const {status}=useAuth();\n", "  if (Date.now() > 0) return <>{children}</>;\n  const {status}=useAuth();\n"))
degis('src/services/fuelPrices.ts', ("  return useSyncExternalStore(subscribe, () => bulletin);", "  return (globalThis as any).lpgYok ? lpgsizFiyat : sahteFiyat;"),
  ("export function useFuelPrices() {", "const sahteFiyat: FuelBulletin = { date: '2027-01-01', prices: { benzin: 77.54, dizel: 84.39, lpg: 47.56 } };\nconst lpgsizFiyat: FuelBulletin = { date: '2027-01-01', prices: { benzin: 77.54, dizel: 84.39 } };\nexport function useFuelPrices() {"))
degis('App.tsx', ("      <VisitSync />\n", "      <VisitSync />\n      {navReady && <SimSurucu />}\n"), ("/** Sekmeler ve pencereler.", "import { SimSurucu } from './sim/Surucu';\n/** Sekmeler ve pencereler."))
degis('src/components/plus/vitrin/PlusVitrin.tsx', ("  const [details, setDetails] = useState(false);\n", "  const [details, setDetails] = useState(false);\n  (globalThis as any).plusSim = { setDetails, setLegal, buy: () => buy() };\n"))
degis('src/components/plus/vitrin/Stage.tsx', ("const [ready, setReady] = useState(false);", "const [ready, setReady] = useState(Boolean((globalThis as any).eskiAcilis));"))
app = json.load(open('app.json', encoding='utf-8'))
app['expo']['updates'] = {'enabled': False, 'checkAutomatically': 'NEVER'}
app['expo'].pop('runtimeVersion', None)
json.dump(app, open('app.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
print('yama tamam')
