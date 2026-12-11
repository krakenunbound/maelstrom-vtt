import { memo } from "react";
import type { MapLight, MapSeeing } from "../session/useSession";

function points(polygon: number[] | null | undefined): string {
  if (!polygon) return "";
  const pairs: string[] = [];
  for (let index = 0; index + 1 < polygon.length; index += 2) pairs.push(`${polygon[index]},${polygon[index + 1]}`);
  return pairs.join(" ");
}

// SVG wedge sector for a rotating lighthouse beam (centred at x, y, spanning angleDeg around rotationDeg).
function sweepWedge(x: number, y: number, radius: number, angleDeg: number, rotationDeg: number): string {
  const half = (Math.min(358, Math.max(4, angleDeg)) * Math.PI) / 360;
  const mid = (rotationDeg * Math.PI) / 180;
  const a1 = mid - half;
  const a2 = mid + half;
  const r = Math.max(1, radius);
  const x1 = x + Math.cos(a1) * r;
  const y1 = y + Math.sin(a1) * r;
  const x2 = x + Math.cos(a2) * r;
  const y2 = y + Math.sin(a2) * r;
  const large = angleDeg > 180 ? 1 : 0;
  return `M ${x} ${y} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r.toFixed(1)} ${r.toFixed(1)} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z`;
}

// Darkness and light on the map. Lights are a glow on the map, never an
// outline: darkness is cut away where light reaches (bright fully, fading to
// the dim edge, only inside the light's own line of sight), and the light's
// colour is added softly on top. The GM sees the same, with the darkness thinned.
// Night vision follows the C&C Player's Handbook: deepvision and darkvision
// see in complete darkness "in shades of gray" (the map shows grey there,
// colour only where real light falls); twilight vision sees colour under
// starlight and torchlight, so night is like dusk and dim light is enough.
export const Lighting = memo(function Lighting({
  width,
  height,
  darkness,
  lights,
  seeing,
  gm,
  twilight = false,
  image,
  ambient = null,
  interiors = [],
}: {
  width: number;
  height: number;
  darkness: number;
  // FG's ambient light: its colour tints the map (where it falls); its areas are lit to its own darkness.
  ambient?: { color: string | null; darkness: number; areas: number[][] } | null;
  // Interior / Roof shadow zones: keep indoor spaces dark during the day while windows/open doors let sunlight spill in.
  interiors?: { id: string; points: number[]; darkness: number }[];
  lights: MapLight[];
  seeing: MapSeeing[];
  gm: boolean;
  twilight?: boolean;
  image?: { url: string; left: number; top: number; width: number; height: number } | null;
}) {
  const tint = ambient?.color && ambient.color.toLowerCase() !== "#ffffff" ? ambient.color : null;
  const hasInteriors = interiors.length > 0;
  if (darkness <= 0.01 && lights.length === 0 && !tint && !hasInteriors) return null;
  const felt = twilight && darkness < 1 ? Math.min(darkness, 0.3) : darkness;
  const darkInteriors = interiors.filter((zone) => {
    const zFelt = twilight && zone.darkness < 1 ? Math.min(zone.darkness, 0.3) : zone.darkness;
    return Math.max(felt, zFelt) >= 0.5;
  });
  // Inside an ambient area the darkness is the ambient light's: the share of the scene's darkness cut away there.
  const areas = ambient?.areas ?? [];
  const areaCut = darkness > 0 ? Math.min(1, Math.max(0, 1 - (ambient?.darkness ?? darkness) / darkness)) : 0;
  const shade = Math.min(0.96, felt * (gm ? 0.5 : 0.96));
  // Subtle natural warm tinting (screen blend): stays realistic in daylight and deepens gently in dark rooms without washing out floor textures.
  const maxDark = hasInteriors ? Math.max(darkness, ...interiors.map((z) => z.darkness)) : darkness;
  const baseGlow = 0.08 + 0.16 * maxDark;
  const animOf = (light: MapLight) => {
    if (!light.animation) return {};
    if (light.animation === "sweep") {
      // Speed 0..1 maps smoothly from 26s/rev (slow lighthouse) down to 2s/rev (fast beacon).
      const sp = Math.min(1, Math.max(0, light.speed ?? 0.35));
      const dur = 26 - 24 * sp;
      return {
        className: "light-anim sweep",
        style: { animationDuration: `${dur.toFixed(2)}s`, transformOrigin: `${light.x}px ${light.y}px` },
      };
    }
    if (light.animation === "strobe") {
      const dur = 1.6 - 1.35 * (light.speed ?? 0.5);
      return {
        className: "light-anim strobe",
        style: { animationDuration: `${Math.max(0.18, dur).toFixed(2)}s`, transformOrigin: `${light.x}px ${light.y}px` },
      };
    }
    const isFlame = light.animation === "torch" || light.animation === "flicker";
    const dur = isFlame ? 2.6 - 1.2 * (light.speed ?? 0.5) : 2.4 - 1.9 * (light.speed ?? 0.5);
    return {
      className: `light-anim ${light.animation}`,
      style: { animationDuration: `${dur.toFixed(2)}s`, transformOrigin: `${light.x}px ${light.y}px` },
    };
  };
  const lightShape = (light: MapLight, fill: string) =>
    light.animation === "sweep" ? (
      <path d={sweepWedge(light.x, light.y, light.dimPx, light.angle ?? 35, light.rotation ?? 0)} fill={fill} {...animOf(light)} />
    ) : (
      <circle cx={light.x} cy={light.y} r={light.dimPx} fill={fill} {...animOf(light)} />
    );
  return (
    <svg className="overlay lighting" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        {lights.map((light, index) => {
          const brightStop = twilight ? 0.9 : light.dimPx > 0 ? Math.min(1, light.brightPx / light.dimPx) : 1;
          // Realistic physical scaling: candles are soft and intimate, torches are warm dungeon firelight,
          // lanterns and spells are crisper; Brightness, Bright falloff, and Dim falloff shape BOTH the
          // darkness cutout AND the visible warm glow so every slider produces immediate visual feedback.
          const ft = light.brightFt ?? 20;
          const isDimSource = ft <= 5;
          const isBrightSource = ft >= 30;
          const isSunBeam = light.id.startsWith("sun:");
          const isBounce = light.id.startsWith("sunb:");
          const defaultIntensity = isBounce ? 82 : isSunBeam ? 90 : isDimSource ? 40 : isBrightSource ? 78 : 62;
          const power = Math.min(1, Math.max(0, (light.intensity ?? defaultIntensity) / 100));
          const fb = Math.min(1, Math.max(0, (light.falloff ?? (isDimSource ? 75 : isBrightSource ? 45 : 60)) / 100));
          const fd = Math.min(1, Math.max(0, (light.dimFalloff ?? (isDimSource ? 80 : isBrightSource ? 58 : 65)) / 100));
          const coreCut = isBounce
            ? Math.min(0.95, Math.max(0.15, light.bounceCut ?? 0.82))
            : isSunBeam
              ? 0.95
              : Math.min(1, power * (0.35 + 0.65 * Math.pow(power, 0.5)) * (isDimSource ? 0.9 : 1.08));
          const bStop = Math.min(0.99, brightStop);
          const brightHold = Math.max(0, Math.min(bStop - 0.02, brightStop * (1 - fb) * 0.85));
          // Higher Bright falloff drops brightness steeply before reaching brightStop (visible in both darkness and glow).
          const brightEdgeRatio = Math.max(0.16, 0.86 - 0.64 * fb);
          const dimStep = isBounce ? coreCut * 0.72 : coreCut * brightEdgeRatio;
          // Higher Dim falloff pulls the dim fade-out tighter toward brightStop instead of lingering to the outer rim.
          const hasDimRing = brightStop < 0.98;
          const dimMid = Math.min(0.98, Math.max(bStop + 0.01, brightStop + (1 - brightStop) * (0.82 - 0.68 * fd)));
          const dimMidRatio = Math.max(0.08, 0.78 - 0.62 * fd);
          const glow = Math.min(0.36, baseGlow * (isBounce ? 0.14 : isSunBeam ? 0.65 : power * 1.15));
          const glowHold = glow * (1 - 0.22 * fb);
          const glowBrightEdge = glow * Math.max(0.1, 0.8 - 0.66 * fb);
          const glowDimMid = glowBrightEdge * Math.max(0.06, 0.76 - 0.64 * fd);
          return (
            <g key={light.id}>
              <clipPath id={`light-reach-${index}`}>
                {light.polygon ? <polygon points={points(light.polygon)} /> : <rect width={width} height={height} />}
              </clipPath>
              <radialGradient id={`light-cut-${index}`} cx={light.x} cy={light.y} r={light.dimPx} gradientUnits="userSpaceOnUse">
                {brightStop <= 0 ? (
                  <>
                    <stop offset="0" stopColor="#000" stopOpacity={coreCut} />
                    <stop offset={dimMid} stopColor="#000" stopOpacity={coreCut * dimMidRatio} />
                    <stop offset="1" stopColor="#000" stopOpacity="0" />
                  </>
                ) : (
                  <>
                    <stop offset="0" stopColor="#000" stopOpacity={coreCut} />
                    {brightHold > 0.01 ? <stop offset={brightHold} stopColor="#000" stopOpacity={coreCut * (1 - 0.12 * fb)} /> : null}
                    <stop offset={bStop} stopColor="#000" stopOpacity={dimStep} />
                    {hasDimRing ? <stop offset={dimMid} stopColor="#000" stopOpacity={dimStep * dimMidRatio} /> : null}
                    <stop offset="1" stopColor="#000" stopOpacity="0" />
                  </>
                )}
              </radialGradient>
              <radialGradient id={`light-glow-${index}`} cx={light.x} cy={light.y} r={light.dimPx} gradientUnits="userSpaceOnUse">
                {brightStop <= 0 ? (
                  <>
                    <stop offset="0" stopColor={light.color} stopOpacity={glow} />
                    <stop offset={dimMid} stopColor={light.color} stopOpacity={glow * dimMidRatio} />
                    <stop offset="1" stopColor={light.color} stopOpacity="0" />
                  </>
                ) : (
                  <>
                    <stop offset="0" stopColor={light.color} stopOpacity={glow} />
                    {brightHold > 0.01 ? <stop offset={brightHold} stopColor={light.color} stopOpacity={glowHold} /> : null}
                    <stop offset={bStop} stopColor={light.color} stopOpacity={glowBrightEdge} />
                    {hasDimRing ? <stop offset={dimMid} stopColor={light.color} stopOpacity={glowDimMid} /> : null}
                    <stop offset="1" stopColor={light.color} stopOpacity="0" />
                  </>
                )}
              </radialGradient>
            </g>
          );
        })}
        {seeing.map((item, index) => (
          <g key={`seeing-${index}`}>
            <clipPath id={`seeing-reach-${index}`}>{item.polygon ? <polygon points={points(item.polygon)} /> : <rect width={width} height={height} />}</clipPath>
            <radialGradient id={`seeing-cut-${index}`} cx={item.x} cy={item.y} r={item.radiusPx} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#000" stopOpacity="0.85" />
              <stop offset="0.85" stopColor="#000" stopOpacity="0.75" />
              <stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
          </g>
        ))}
        {image && seeing.length > 0 && (felt >= 0.5 || darkInteriors.length > 0) ? (
          <>
            <filter id="night-grey" colorInterpolationFilters="sRGB">
              <feColorMatrix type="saturate" values="0" />
              <feComponentTransfer>
                <feFuncR type="linear" slope="0.8" />
                <feFuncG type="linear" slope="0.8" />
                <feFuncB type="linear" slope="0.85" />
              </feComponentTransfer>
            </filter>
            {darkInteriors.length > 0 && felt < 0.5 ? (
              <clipPath id="dark-interiors-clip">
                {darkInteriors.map((zone) => (
                  <polygon key={`grey-zone-${zone.id}`} points={points(zone.points)} />
                ))}
              </clipPath>
            ) : null}
            <mask id="night-grey-area" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
              <g clipPath={darkInteriors.length > 0 && felt < 0.5 ? "url(#dark-interiors-clip)" : undefined}>
                {seeing.map((item, index) =>
                  // Truesight and Devil's Sight see in colour; darkvision (and infravision) in shades of grey.
                  item.colour ? null : (
                    <circle key={`grey-${index}`} cx={item.x} cy={item.y} r={item.radiusPx} fill="#fff" clipPath={`url(#seeing-reach-${index})`} />
                  ),
                )}
              </g>
              {lights.map((light, index) => (
                <g key={light.id} clipPath={hasInteriors && (light.id.startsWith("sun:") || light.id.startsWith("sunb:")) ? "url(#interiors-clip)" : undefined}>
                  <g clipPath={`url(#light-reach-${index})`}>{lightShape(light, `url(#light-cut-${index})`)}</g>
                </g>
              ))}
            </mask>
          </>
        ) : null}
        {hasInteriors ? (
          <clipPath id="interiors-clip">
            {interiors.map((zone) => (
              <polygon key={`in-clip-${zone.id}`} points={points(zone.points)} />
            ))}
          </clipPath>
        ) : null}
        {areas.length ? (
          <clipPath id="ambient-areas">
            {areas.map((area, index) => (
              <polygon key={index} points={points(area)} />
            ))}
          </clipPath>
        ) : null}
        {hasInteriors ? (
          <mask id="outdoor-only-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
            <rect width={width} height={height} fill="#fff" />
            {interiors.map((zone) => (
              <polygon key={`out-cut-${zone.id}`} points={points(zone.points)} fill="#000" />
            ))}
          </mask>
        ) : null}
        <mask id="darkness-cut" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
          <rect width={width} height={height} fill="#fff" />
          {areaCut > 0 ? areas.map((area, index) => <polygon key={`ambient-${index}`} points={points(area)} fill="#000" fillOpacity={areaCut} />) : null}
          {lights.map((light, index) => (
            <g key={light.id} clipPath={hasInteriors && (light.id.startsWith("sun:") || light.id.startsWith("sunb:")) ? "url(#interiors-clip)" : undefined}>
              <g clipPath={`url(#light-reach-${index})`}>{lightShape(light, `url(#light-cut-${index})`)}</g>
            </g>
          ))}
          {seeing.map((item, index) => (
            <circle key={`seeing-${index}`} cx={item.x} cy={item.y} r={item.radiusPx} fill={`url(#seeing-cut-${index})`} clipPath={`url(#seeing-reach-${index})`} />
          ))}
        </mask>
      </defs>
      {image && seeing.length > 0 && (felt >= 0.5 || darkInteriors.length > 0) ? (
        <image href={image.url} x={image.left} y={image.top} width={image.width} height={image.height} preserveAspectRatio="none" filter="url(#night-grey)" mask="url(#night-grey-area)" />
      ) : null}
      {/* Outdoor ambient tint (dawn/morning/dusk/moonlight): outside interior zones when interiors are defined. */}
      {tint ? (
        <g mask={hasInteriors ? "url(#outdoor-only-mask)" : undefined}>
          <rect className="ambient-tint" width={width} height={height} fill={tint} fillOpacity={gm ? 0.35 : 0.6} style={{ mixBlendMode: "multiply" }} clipPath={areas.length ? "url(#ambient-areas)" : undefined} />
        </g>
      ) : null}
      {shade > 0 ? (
        <g mask={hasInteriors ? "url(#outdoor-only-mask)" : undefined}>
          <rect width={width} height={height} fill="#03050a" fillOpacity={shade} mask="url(#darkness-cut)" />
        </g>
      ) : null}
      {hasInteriors ? (
        <g className="interior-shadows" mask="url(#darkness-cut)">
          {interiors.map((zone) => {
            const zFelt = twilight && zone.darkness < 1 ? Math.min(zone.darkness, 0.3) : zone.darkness;
            const zShade = Math.min(0.96, Math.max(felt, zFelt) * (gm ? 0.5 : 0.96));
            return zShade > 0 ? <polygon key={`shade-${zone.id}`} points={points(zone.points)} fill="#03050a" fillOpacity={zShade} /> : null;
          })}
        </g>
      ) : null}
      <g className="light-glow">
        {lights.map((light, index) => {
          const isSun = light.id.startsWith("sun:") || light.id.startsWith("sunb:");
          return (
            <g key={light.id} clipPath={hasInteriors && isSun ? "url(#interiors-clip)" : undefined}>
              <g clipPath={`url(#light-reach-${index})`}>
                {lightShape(light, `url(#light-glow-${index})`)}
                {darkness < 0.35 && !isSun && light.animation !== "sweep" && light.brightPx > 0 ? (
                  <circle cx={light.x} cy={light.y} r={light.brightPx} fill="none" stroke={light.color} strokeOpacity={0.14} strokeWidth={1.5} />
                ) : null}
                {darkness < 0.35 && !isSun && light.animation !== "sweep" && light.dimPx > light.brightPx ? (
                  <circle cx={light.x} cy={light.y} r={light.dimPx} fill="none" stroke={light.color} strokeOpacity={0.09} strokeWidth={1.25} strokeDasharray="8 6" />
                ) : null}
              </g>
            </g>
          );
        })}
      </g>
    </svg>
  );
});
