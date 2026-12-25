import { type ReactNode, useState } from "react";

import type { Branding, BrandingComponent } from "@/lib/api";

const colorNames: [keyof NonNullable<Branding["colors"]>, string][] = [
  ["primary", "Primary"],
  ["secondary", "Secondary"],
  ["accent", "Accent"],
  ["background", "Background"],
  ["textPrimary", "Text"],
  ["textSecondary", "Muted text"],
  ["link", "Link"],
];

/** A page's visual identity: what the `branding` format measured, drawn. */
export function BrandingView({ branding }: { branding: Branding }) {
  const { colors = {}, typography = {}, components = {}, images = {}, spacing = {} } = branding;
  const { fontFamilies = {}, fontSizes = {}, fontWeights = {} } = typography;
  const swatches = colorNames.flatMap(([key, label]) => {
    const color = colors[key];
    return color ? [{ label, color }] : [];
  });
  const families = [
    ["Headings", fontFamilies.heading],
    ["Body", fontFamilies.primary],
    ["Code", fontFamilies.code],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const details = [
    ["Name", branding.brandName],
    ["Color scheme", branding.colorScheme],
    ["Heading sizes", [fontSizes.h1, fontSizes.h2, fontSizes.h3].filter(Boolean).join(", ")],
    ["Body size", fontSizes.body],
    ["Weights", [fontWeights.regular, fontWeights.bold].filter(Boolean).join(", ")],
    ["Corner radius", spacing.borderRadius],
    ["Spacing unit", spacing.baseUnit ? `${spacing.baseUnit}px` : undefined],
  ].filter((row): row is [string, string] => Boolean(row[1]));
  const logo = branding.logo ?? images.logo;

  return (
    <div className="flex flex-col gap-6">
      {logo && (
        <Part title="Logo">
          <Picture
            src={logo}
            alt={images.logoAlt || "Logo"}
            className="max-h-14 max-w-[70%] object-contain"
            frame="grid min-h-28 place-items-center p-6"
            background={colors.background}
          />
        </Part>
      )}
      {swatches.length > 0 && (
        <Part title="Colors">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3">
            {swatches.map(({ label, color }) => (
              <li key={label} className="min-w-0">
                <span
                  className="block h-14 rounded-[6px] border border-border"
                  style={{ backgroundColor: color }}
                />
                <span className="mt-1.5 block text-[13px] leading-[18px] font-medium">{label}</span>
                <span className="block font-code text-xs tracking-normal text-muted-foreground">
                  {color}
                </span>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {families.length > 0 && (
        <Part title="Fonts">
          <Rows rows={families} />
        </Part>
      )}
      {(components.buttonPrimary || components.buttonSecondary) && (
        <Part title="Buttons">
          <div
            className="flex flex-wrap gap-3 rounded-[6px] border border-border p-4"
            style={{ backgroundColor: colors.background }}
          >
            <SampleButton look={components.buttonPrimary}>Primary</SampleButton>
            <SampleButton look={components.buttonSecondary}>Secondary</SampleButton>
          </div>
        </Part>
      )}
      {details.length > 0 && (
        <Part title="Details">
          <Rows rows={details} />
        </Part>
      )}
      {images.ogImage && (
        <Part title="Share image">
          <Picture src={images.ogImage} alt="Share image" className="w-full" />
        </Part>
      )}
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2.5 text-sm font-medium tracking-[-0.02em]">{title}</h4>
      {children}
    </section>
  );
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-border border-y border-border">
      {rows.map(([name, value]) => (
        <div key={name} className="flex justify-between gap-4 py-2 text-[13px] leading-[18px]">
          <dt className="shrink-0 text-muted-foreground">{name}</dt>
          <dd className="min-w-0 text-right break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SampleButton({ look, children }: { look?: BrandingComponent; children: ReactNode }) {
  if (!look) return null;
  return (
    <span
      className="inline-flex h-9 items-center px-4 text-sm font-medium"
      style={{
        backgroundColor: look.background,
        color: look.textColor,
        border: look.borderColor ? `1px solid ${look.borderColor}` : undefined,
        borderRadius: look.borderRadius,
        boxShadow: look.shadow,
      }}
    >
      {children}
    </span>
  );
}

/** An image from the scraped site, or its address when it doesn't load here. */
function Picture({
  src,
  alt,
  className,
  frame = "overflow-hidden",
  background,
}: {
  src: string;
  alt: string;
  className: string;
  frame?: string;
  background?: string;
}) {
  const [broken, setBroken] = useState(false);
  if (broken || !/^(https?:|data:image\/)/i.test(src))
    return (
      <p className="line-clamp-3 text-[13px] leading-[18px] break-all text-muted-foreground">
        {src}
      </p>
    );
  return (
    <div
      className={`rounded-[6px] border border-border ${frame}`}
      style={{ backgroundColor: background }}
    >
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={className}
      />
    </div>
  );
}
