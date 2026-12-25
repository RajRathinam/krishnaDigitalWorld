import React from 'react';
import { View, Text, ScrollView, Pressable, Linking, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { MapPin, Phone, MessageCircle, Navigation, ChevronRight, QrCode, Tag, Sparkles, Zap, Crown, Store, Clock, BadgeCheck } from 'lucide-react-native';
import ProductCard from '@/components/ProductCard';
import Skeleton from '@/components/Skeleton';
import { productApi } from '@/services/api';
import { useShopInfo } from '@/contexts/ShopInfoContext';
import { useNetwork } from '@/contexts/NetworkContext';
import { PRICE_RANGES } from '@/constants/priceRanges';

/** "New Arrivals" style two-tone heading with an optional View All link (same look as the existing home sections). */
export const SectionTitle = ({ first, second, subtitle, onViewAll }: { first: string; second: string; subtitle?: string; onViewAll?: () => void }) => (
  <View className="px-5 flex-row justify-between items-center mb-4">
    <View className="flex-1 pr-3">
      <View className="flex-row items-baseline flex-wrap">
        <Text className="text-2xl font-black text-[#1a1a1a]">{first} </Text>
        <Text className="text-2xl font-black text-[#FFC107]">{second}</Text>
      </View>
      {subtitle ? <Text className="text-[13px] text-[#666666] mt-1">{subtitle}</Text> : null}
    </View>
    {onViewAll ? (
      <Pressable onPress={onViewAll} hitSlop={8}>
        <Text className="text-[#FFC107] font-bold text-sm">View All</Text>
      </Pressable>
    ) : null}
  </View>
);

/** Horizontal row of compact product cards. Hidden when the list loaded empty. */
export const ProductRail = ({ products, loading, first, second, subtitle, onViewAll }: {
  products: any[]; loading: boolean; first: string; second: string; subtitle?: string; onViewAll?: () => void;
}) => {
  if (!loading && !products.length) return null;
  return (
    <View className="py-3">
      <SectionTitle first={first} second={second} subtitle={subtitle} onViewAll={onViewAll} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20 }}>
        {loading && !products.length
          ? [1, 2, 3].map((i) => (
            <View key={i} style={{ width: 180, marginRight: 16, marginBottom: 16, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', backgroundColor: '#fff' }}>
              <Skeleton height={128} borderRadius={12} style={{ marginBottom: 12 }} />
              <Skeleton height={14} width="80%" borderRadius={4} style={{ marginBottom: 8 }} />
              <Skeleton height={14} width="50%" borderRadius={4} />
            </View>
          ))
          : products.map((item: any) => <ProductCard key={item.id || item._id} product={item} isCompact />)}
      </ScrollView>
    </View>
  );
};

/** Best sellers (most ordered products) */
export const BestSellersRail = () => {
  const router = useRouter();
  const { isOffline } = useNetwork();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['best-sellers-products'],
    queryFn: () => productApi.getBestSellers(10),
  });
  const products = data?.data || [];
  return (
    <ProductRail
      products={products}
      loading={(isLoading || isOffline) && !isError}
      first="Best"
      second="Sellers"
      subtitle="What everyone is buying right now"
      onViewAll={() => router.push('/best-sellers')}
    />
  );
};

/** One product row for a category (hidden when the category has no products) */
const CategoryRail = ({ category }: { category: any }) => {
  const router = useRouter();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['home-category-rail', category.slug],
    queryFn: () => productApi.getProducts({ categorySlug: category.slug, limit: 10, sortBy: 'created_at', sortOrder: 'desc' }),
    enabled: !!category.slug,
  });
  if (isError) return null;
  const products = data?.data?.products || [];
  return (
    <ProductRail
      products={products}
      loading={isLoading}
      first="Top in"
      second={category.name}
      onViewAll={() => router.push({ pathname: '/category/products', params: { category: category.slug, categoryName: category.name } })}
    />
  );
};

/** A product row for each of the first few categories */
export const CategoryRails = ({ categories, max = 4 }: { categories: any[]; max?: number }) => {
  const { isOffline } = useNetwork();
  if (isOffline || !categories?.length) return null;
  return (
    <>
      {categories.filter((c) => c?.slug).slice(0, max).map((c) => <CategoryRail key={c.id || c.slug} category={c} />)}
    </>
  );
};

// Index into PRICE_RANGES + card look
const BUDGET_TILES: {
  range: number; note: string; Icon: any;
  colors: [string, string]; fg: string; sub: string; pillBg: string; pillFg: string;
}[] = [
  { range: 4, note: 'Budget Picks', Icon: Tag, colors: ['#FFC107', '#FF8F00'], fg: '#1a1a1a', sub: 'rgba(26,26,26,0.7)', pillBg: '#1a1a1a', pillFg: '#FFC107' },
  { range: 5, note: 'Value Buys', Icon: Sparkles, colors: ['#34D399', '#059669'], fg: '#ffffff', sub: 'rgba(255,255,255,0.85)', pillBg: '#ffffff', pillFg: '#047857' },
  { range: 6, note: 'Smart Upgrades', Icon: Zap, colors: ['#60A5FA', '#1D4ED8'], fg: '#ffffff', sub: 'rgba(255,255,255,0.85)', pillBg: '#ffffff', pillFg: '#1D4ED8' },
  { range: 7, note: 'Premium Range', Icon: Crown, colors: ['#2B2B2B', '#0A0A0A'], fg: '#FFC107', sub: 'rgba(255,255,255,0.75)', pillBg: '#FFC107', pillFg: '#1a1a1a' },
];

/** ₹2,500 → ₹2.5K, ₹25,000 → ₹25K: keeps the range on one line in a half-width tile */
const compactRupees = (n: number) => `₹${n >= 1000 ? `${+(n / 1000).toFixed(1)}K` : n}`;
const budgetLabel = (range: number) => {
  const r = PRICE_RANGES[range];
  if (!r) return '';
  if (r.min != null && r.max != null) return `${compactRupees(r.min)} – ${compactRupees(r.max)}`;
  if (r.min != null) return `${compactRupees(r.min)}+`;
  return r.max != null ? `Under ${compactRupees(r.max)}` : r.label;
};

/** Shop by Budget: opens the shop with that price filter */
const BUDGET_GAP = 12;
const BUDGET_TILE_HEIGHT = 150;

export const ShopByBudget = () => {
  const router = useRouter();
  const { width } = useWindowDimensions();
  // Pixel width (not '48%'): 2 tiles + 1 gap inside the px-5 (20 + 20) section padding
  const tileWidth = Math.floor((width - 40 - BUDGET_GAP) / 2);

  return (
    <View className="py-3">
      <SectionTitle first="Shop by" second="Budget" subtitle="Find the best products in your price range" />
      <View style={{ paddingHorizontal: 20, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: BUDGET_GAP }}>
        {BUDGET_TILES.map((t) => (
          // Static style only: NativeWind's Pressable wrapper does not apply a style function reliably
          <TouchableOpacity
            key={t.range}
            activeOpacity={0.85}
            onPress={() => router.push({ pathname: '/shop', params: { priceRange: String(t.range) } })}
            style={{
              width: tileWidth, height: BUDGET_TILE_HEIGHT, borderRadius: 20, backgroundColor: t.colors[1],
              shadowColor: t.colors[1], shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 5,
            }}
          >
            <LinearGradient
              colors={t.colors}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{ flex: 1, borderRadius: 20, padding: 14, overflow: 'hidden' }}
            >
              {/* Decorative circles + big faded icon in the corner */}
              <View style={{ position: 'absolute', top: -34, right: -34, width: 110, height: 110, borderRadius: 55, backgroundColor: 'rgba(255,255,255,0.16)' }} />
              <View style={{ position: 'absolute', bottom: -46, left: -30, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.08)' }} />
              <View style={{ position: 'absolute', right: -6, bottom: -6, opacity: 0.18 }}>
                <t.Icon size={64} color={t.fg} />
              </View>

              <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' }}>
                <t.Icon size={19} color={t.fg} />
              </View>

              <Text numberOfLines={1} style={{ marginTop: 10, fontSize: 10, fontWeight: '800', letterSpacing: 1, color: t.sub }}>
                {t.note.toUpperCase()}
              </Text>
              <Text numberOfLines={1} style={{ marginTop: 2, fontSize: 17, fontWeight: '900', color: t.fg }}>
                {budgetLabel(t.range)}
              </Text>

              {/* Same spot on every tile */}
              <View style={{ position: 'absolute', left: 14, bottom: 14, flexDirection: 'row', alignItems: 'center', backgroundColor: t.pillBg, borderRadius: 999, paddingLeft: 10, paddingRight: 6, paddingVertical: 5 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: t.pillFg }}>Shop now</Text>
                <ChevronRight size={13} color={t.pillFg} />
              </View>
            </LinearGradient>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

/** Offline store gift: visit the store, scan the counter QR, win a gift */
export const GiftScanBanner = () => {
  const router = useRouter();
  return (
    <Pressable onPress={() => router.push('/offline-scan')} style={{ marginHorizontal: 16, marginVertical: 12 }} className="active:opacity-90">
      <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: '#1a1a1a', minHeight: 110 }}>
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '45%', backgroundColor: 'rgba(255,193,7,0.18)' }} />
        <View style={{ padding: 18, paddingRight: 120 }}>
          <View className="flex-row items-center">
            <QrCode size={14} color="#FFC107" />
            <Text style={{ color: '#FFC107', fontSize: 11, fontWeight: '800', marginLeft: 6, letterSpacing: 1 }}>IN-STORE GIFT</Text>
          </View>
          <Text style={{ color: '#ffffff', fontSize: 17, fontWeight: '900', marginTop: 6, lineHeight: 22 }}>Shop at our store & win a gift</Text>
          <Text style={{ color: '#a3a3a3', fontSize: 11, marginTop: 4 }}>Scan the QR at the counter after billing</Text>
          <View style={{ backgroundColor: '#FFC107', alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginTop: 10 }}>
            <Text style={{ color: '#1a1a1a', fontSize: 10, fontWeight: '800' }}>Scan & Win →</Text>
          </View>
        </View>
        <Image source={require('../../assets/images/gift.png')} style={{ width: 100, height: 100, position: 'absolute', right: 12, bottom: 6 }} contentFit="contain" />
      </View>
    </Pressable>
  );
};

const digits = (v: any) => String(v || '').replace(/\D/g, '');
const squash = (v: any) => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** "9566690002" -> "95666 90002" */
const prettyPhone = (p: string) => (p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p);

/** Address, plus city/state/pincode only when the address does not already include them */
const buildAddress = (info: any) => {
  const address = String(info.address || '').trim();
  const have = squash(address);
  const extra = [info.city, info.state, info.pincode]
    .map((p: any) => String(p || '').trim())
    .filter((p) => p && !have.includes(squash(p)));
  return [address, ...extra].filter(Boolean).join(', ');
};

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const toMinutes = (t: any) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const to12h = (t: string) => {
  const mins = toMinutes(t);
  if (mins == null) return t;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
};

/** Open / closed right now in shop time (IST), from the business hours set in the admin panel; null when not set */
const storeStatus = (hours: any): { open: boolean; text: string } | null => {
  if (!hours || typeof hours !== 'object') return null;
  const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000);
  const today = hours[DAYS[ist.getDay()]];
  if (!today) return null;
  if (today.closed || today.isClosed) return { open: false, text: 'Closed today' };
  const open = toMinutes(today.open);
  const close = toMinutes(today.close);
  if (open == null || close == null) return null;
  const now = ist.getHours() * 60 + ist.getMinutes();
  if (now < open) return { open: false, text: `Opens at ${to12h(today.open)}` };
  if (now >= close) return { open: false, text: 'Closed now' };
  return { open: true, text: `Open now · till ${to12h(today.close)}` };
};

const PERKS = [
  { icon: Sparkles, label: 'See it live' },
  { icon: BadgeCheck, label: 'Expert advice' },
  { icon: QrCode, label: 'Scan & win gifts' },
];

/** Visit our store: address + call / WhatsApp / directions, from the shop info set in the admin panel */
export const StoreVisitCard = () => {
  const { shopInfo } = useShopInfo();
  if (!shopInfo) return null;

  const addressLine = buildAddress(shopInfo);
  const phone = digits(shopInfo.supportPhone || shopInfo.phone);
  const whatsapp = digits(shopInfo.whatsappNumber);
  if (!addressLine && !phone && !whatsapp) return null;

  const status = storeStatus(shopInfo.businessHours);
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  const directions = () => {
    const q = encodeURIComponent(addressLine || shopInfo.shopName || 'Sri Krishna Digital World');
    open(`https://www.google.com/maps/search/?api=1&query=${q}`);
  };

  return (
    <View
      style={{
        marginHorizontal: 16,
        marginVertical: 12,
        borderRadius: 20,
        backgroundColor: '#ffffff',
        borderWidth: 1,
        borderColor: '#F1F1F1',
        shadowColor: '#000',
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 3,
      }}
    >
      {/* Dark header */}
      <LinearGradient
        colors={['#1a1a1a', '#2f2f2f']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, overflow: 'hidden' }}
      >
        <View style={{ position: 'absolute', width: 140, height: 140, borderRadius: 70, backgroundColor: '#FFC107', opacity: 0.12, right: -40, top: -50 }} />
        <View style={{ position: 'absolute', width: 70, height: 70, borderRadius: 35, backgroundColor: '#FFC107', opacity: 0.1, right: 70, bottom: -35 }} />

        <View className="flex-row items-center">
          <View className="flex-1 pr-3">
            <View className="flex-row items-center">
              <MapPin size={12} color="#FFC107" />
              <Text style={{ color: '#FFC107', fontSize: 11, fontWeight: '800', marginLeft: 5, letterSpacing: 1.2 }}>VISIT OUR STORE</Text>
            </View>
            <Text style={{ color: '#ffffff', fontSize: 18, fontWeight: '900', marginTop: 6 }} numberOfLines={1}>
              {shopInfo.shopName || 'Sri Krishna Digital World'}
            </Text>
            {shopInfo.city ? (
              <Text style={{ color: '#a3a3a3', fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {shopInfo.city}
                {shopInfo.state ? `, ${shopInfo.state}` : ''}
              </Text>
            ) : null}
            {status ? (
              <View
                className="flex-row items-center self-start mt-2.5 rounded-full px-2.5 py-1"
                style={{ backgroundColor: status.open ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.15)' }}
              >
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: status.open ? '#22C55E' : '#EF4444', marginRight: 6 }} />
                <Clock size={11} color={status.open ? '#86EFAC' : '#FCA5A5'} />
                <Text style={{ color: status.open ? '#86EFAC' : '#FCA5A5', fontSize: 11, fontWeight: '700', marginLeft: 4 }}>{status.text}</Text>
              </View>
            ) : null}
          </View>
          <View style={{ width: 56, height: 56, borderRadius: 16, backgroundColor: '#FFC107', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-6deg' }] }}>
            <Store size={28} color="#1a1a1a" />
          </View>
        </View>
      </LinearGradient>

      {/* Body */}
      <View style={{ padding: 16 }}>
        {addressLine ? (
          <Pressable onPress={directions} className="flex-row items-start active:opacity-70">
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#FFF8E1', alignItems: 'center', justifyContent: 'center' }}>
              <MapPin size={17} color="#F59E0B" />
            </View>
            <View className="flex-1 ml-3">
              <Text style={{ fontSize: 10, fontWeight: '700', color: '#9CA3AF', letterSpacing: 0.8 }}>ADDRESS</Text>
              <Text style={{ fontSize: 13, color: '#1a1a1a', lineHeight: 19, marginTop: 1 }} numberOfLines={3}>
                {addressLine}
              </Text>
            </View>
          </Pressable>
        ) : null}

        {phone ? (
          <Pressable onPress={() => open(`tel:${phone}`)} className={`flex-row items-center active:opacity-70 ${addressLine ? 'mt-3' : ''}`}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' }}>
              <Phone size={16} color="#16A34A" />
            </View>
            <View className="flex-1 ml-3">
              <Text style={{ fontSize: 10, fontWeight: '700', color: '#9CA3AF', letterSpacing: 0.8 }}>CALL US</Text>
              <Text style={{ fontSize: 14, color: '#1a1a1a', fontWeight: '700', marginTop: 1 }}>+91 {prettyPhone(phone)}</Text>
            </View>
          </Pressable>
        ) : null}

        {/* Why visit */}
        <View className="flex-row flex-wrap mt-4" style={{ gap: 6 }}>
          {PERKS.map(({ icon: Icon, label }) => (
            <View key={label} className="flex-row items-center rounded-full px-2.5 py-1.5" style={{ backgroundColor: '#F5F5F5' }}>
              <Icon size={12} color="#F59E0B" />
              <Text style={{ fontSize: 11, fontWeight: '600', color: '#404040', marginLeft: 4 }}>{label}</Text>
            </View>
          ))}
        </View>

        {/* Actions */}
        <View className="flex-row mt-4" style={{ gap: 8 }}>
          {addressLine ? (
            <Pressable
              onPress={directions}
              className="flex-row items-center justify-center rounded-xl active:opacity-80"
              style={{ flex: 1.4, backgroundColor: '#FFC107', paddingVertical: 12 }}
            >
              <Navigation size={16} color="#1a1a1a" />
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#1a1a1a', marginLeft: 6 }}>Directions</Text>
            </Pressable>
          ) : null}
          {phone ? (
            <Pressable
              onPress={() => open(`tel:${phone}`)}
              className="flex-1 flex-row items-center justify-center rounded-xl active:opacity-80"
              style={{ backgroundColor: '#F3F4F6', paddingVertical: 12 }}
            >
              <Phone size={15} color="#1a1a1a" />
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#1a1a1a', marginLeft: 6 }}>Call</Text>
            </Pressable>
          ) : null}
          {whatsapp ? (
            <Pressable
              onPress={() => open(`https://wa.me/${whatsapp.length === 10 ? `91${whatsapp}` : whatsapp}`)}
              className="flex-1 flex-row items-center justify-center rounded-xl active:opacity-80"
              style={{ backgroundColor: '#25D366', paddingVertical: 12 }}
            >
              <MessageCircle size={15} color="#ffffff" />
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#ffffff', marginLeft: 6 }}>Chat</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
};
