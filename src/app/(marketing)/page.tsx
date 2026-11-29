import { Hero, IndustriesMarquee } from "@/features/marketing/hero";
import { Showcase, TwoPaths } from "@/features/marketing/showcase";
import { Capabilities, Developers, Faq, FinalCta, HowItWorks, Metrics, Trust } from "@/features/marketing/sections";
import { Pricing } from "@/features/marketing/pricing";

export default function LandingPage() {
  return (
    <>
      <Hero />
      <IndustriesMarquee />
      <Showcase />
      <TwoPaths />
      <HowItWorks />
      <Capabilities />
      <Trust />
      <Developers />
      <Metrics />
      <Pricing />
      <Faq />
      <FinalCta />
    </>
  );
}
