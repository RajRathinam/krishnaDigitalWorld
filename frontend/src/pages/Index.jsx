/**
 * Index Page - E-Commerce Home Page
 *
 * Section order:
 *   Hero (banner carousel + deal / new-arrival tiles) → service strip →
 *   categories → quick picks → deal of the day → best sellers →
 *   [ad: middle] → featured grid → new arrivals → brands →
 *   [ad: bottom] → showroom & help
 *
 * Advertisements are rendered at their configured positions:
 *  • homepage_top    → Slim banner immediately below the Header
 *  • homepage_middle → Carousel after Best Sellers
 *  • homepage_bottom → Carousel after the brand strip
 *  • sidebar         → Fixed floating card on the right edge
 *  • popup           → Session modal shown 2 s after page load (once per session)
 */

import { useEffect } from "react";
import AOS from "aos";
import "aos/dist/aos.css";

import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import {
  HeroSlider,
  TrustBadges,
  CategoryGrid,
  SubcategorySlider,
  DealOfTheDay,
  BestSellers,
  ProductShowcase,
  NewArrivals,
  BrandShowcase,
  StoreVisit,
  AdvertisementCarousel,
} from "@/components/home";
import FestivalHomeBanner from "@/components/festival/FestivalHomeBanner";

const Reveal = ({ children }) => <div data-aos="fade-up">{children}</div>;

const Index = () => {
  useEffect(() => {
    AOS.init({
      duration: 600,
      easing: "ease-out-cubic",
      once: true,
      offset: 40,
      disable: () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || window.innerWidth < 768,
    });
  }, []);

  return (
    <div className="min-h-screen bg-background overflow-x-hidden w-full">
      <Header />
      <AdvertisementCarousel position="homepage_top" />

      <main className="relative pb-2">
        <HeroSlider />
        <TrustBadges />

        {/* festival banner (admin > Festival Themes): just above the categories, like the app */}
        <FestivalHomeBanner />

        <Reveal><CategoryGrid /></Reveal>
        <Reveal><SubcategorySlider /></Reveal>
        <Reveal><DealOfTheDay /></Reveal>
        <Reveal><BestSellers /></Reveal>

        <Reveal><AdvertisementCarousel position="homepage_middle" /></Reveal>

        <Reveal><ProductShowcase /></Reveal>
        <Reveal><NewArrivals /></Reveal>
        <Reveal><BrandShowcase /></Reveal>

        <Reveal><AdvertisementCarousel position="homepage_bottom" /></Reveal>

        <Reveal><StoreVisit /></Reveal>
      </main>

      <Footer />

      <AdvertisementCarousel position="sidebar" />
      <AdvertisementCarousel position="popup" />
    </div>
  );
};

export default Index;
