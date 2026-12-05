import type { MapLight, MapSeeing } from "../session/useSession";

function points(polygon: number[] | null | undefined): string {
  if (!polygon) return "";
  const pairs: string[] = [];
  for (let index = 0; index + 1 < polygon.length; index += 2) pairs.push(`${polygon[index]},${polygon[index + 1]}`);
  return pairs.join(" ");
}

// Darkness and light on the map. Lights are a glow on the map, never an
// outline: darkness is cut away where light reaches (bright fully, fading to
// the dim edge, only inside the light's own line of sight), and the light's
// colour is added softly on top. The GM sees the same, with the darkness thinned.
// Night vision follows the C&C Player's Handbook: deepvision and darkvision
// see in complete darkness "in shades of gray" (the map shows grey there,
// colour only where real light falls); twilight vision sees colour under
// starlight and torchlight, so night is like dusk and dim light is enough.
export function Lighting({
  width,
  height,
  darkness,
  lights,
  seeing,
  gm,
  twilight = false,
  image,
  ambient = null,
}: {
  width: number;
  height: number;
  darkness: number;
  // FG's ambient light: its colour tints the map (where it falls); its areas are lit to its own darkness.
  ambient?: { color: string | null; darkness: number; areas: number[][] } | null;
  lights: MapLight[];
  seeing: MapSeeing[];
  gm: boolean;
  twilight?: boolean;
  image?: { url: string; left: number; top: number; width: number; height: number } | null;
}) {
  const tint = ambient?.color && ambient.color.toLowerCase() !== "#ffffff" ? ambient.color : null;
  if (darkness <= 0.01 && lights.length === 0 && !tint) return null;
  const felt = twilight && darkness < 1 ? Math.min(darkness, 0.3) : darkness;
  // Inside an ambient area the darkness is the ambient light's: the share of the scene's darkness cut away there.
  const areas = ambient?.areas ?? [];
  const areaCut = darkness > 0 ? Math.min(1, Math.max(0, 1 - (ambient?.darkness ?? darkness) / darkness)) : 0;
  const shade = Math.min(0.96, felt * (gm ? 0.5 : 0.96));
  // Warm the lit area clearly even on a bright map, and stronger as darkness deepens.
  const baseGlow = 0.22 + 0.24 * darkness;
  const animOf = (light: MapLight) => {
    if (!light.animation) return {};
    const isFlame = light.animation === "torch" || light.animation === "flicker";
    const dur = isFlame ? 2.6 - 1.2 * (light.speed ?? 0.5) : 2.4 - 1.9 * (light.speed ?? 0.5);
    return {
      className: `light-anim ${light.animation}`,
      style: { animationDuration: `${dur.toFixed(2)}s`, transformOrigin: `${light.x}px ${light.y}px` },
    };
  };
  return (
    <svg className="overlay lighting" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <defs>
        {lights.map((light, index) => {
          const brightStop = twilight ? 0.9 : light.dimPx > 0 ? Math.min(1, light.brightPx / light.dimPx) : 1;
          // Differentiate source intensity physically: candles/glowsticks are very dim & intimate;
          // torches are warm standard firelight; lanterns/flashlights/daylight are crisp and very bright.
          const ft = light.brightFt ?? 20;
          const isDimSource = ft <= 5;
          const isBrightSource = ft >= 30;
          const coreCut = isDimSource ? 0.76 : 1;
          const brightHold = isDimSource ? brightStop * 0.65 : isBrightSource ? brightStop * 0.96 : brightStop * 0.92;
          const dimStep = isDimSource ? 0.36 : isBrightSource ? 0.64 : 0.56;
          const dimMid = Math.min(0.98, brightStop + (1 - brightStop) * 0.42);
          const glow = Math.min(0.68, baseGlow * (isDimSource ? 0.55 : isBrightSource ? 1.28 : 1));
          return (
            <g key={light.id}>
              <clipPath id={`light-reach-${index}`}>
                {light.polygon ? <polygon points={points(light.polygon)} /> : <rect width={width} height={height} />}
              </clipPath>
              <radialGradient id={`light-cut-${index}`} cx={light.x} cy={light.y} r={light.dimPx} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#000" stopOpacity={coreCut} />
                <stop offset={brightHold} stopColor="#000" stopOpacity={coreCut} />
                <stop offset={Math.min(0.99, brightStop)} stopColor="#000" stopOpacity={dimStep} />
                <stop offset={dimMid} stopColor="#000" stopOpacity={dimStep * 0.65} />
                <stop offset="1" stopColor="#000" stopOpacity="0" />
              </radialGradient>
              <radialGradient id={`light-glow-${index}`} cx={light.x} cy={light.y} r={light.dimPx} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={light.color} stopOpacity={glow} />
                <stop offset={brightStop} stopColor={light.color} stopOpacity={glow * (isBrightSource ? 0.55 : isDimSource ? 0.35 : 0.45)} />
                <stop offset="1" stopColor={light.color} stopOpacity="0" />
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
        <filter id="night-grey" colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="0.8" />
            <feFuncG type="linear" slope="0.8" />
            <feFuncB type="linear" slope="0.85" />
          </feComponentTransfer>
        </filter>
        <mask id="night-grey-area" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
          {seeing.map((item, index) =>
            // Truesight and Devil's Sight see in colour; darkvision (and infravision) in shades of grey.
            item.colour ? null : (
            <circle key={`grey-${index}`} cx={item.x} cy={item.y} r={item.radiusPx} fill="#fff" clipPath={`url(#seeing-reach-${index})`} />
          ))}
          {lights.map((light, index) => (
            <g key={light.id} clipPath={`url(#light-reach-${index})`}>
              <circle cx={light.x} cy={light.y} r={light.dimPx} fill={`url(#light-cut-${index})`} {...animOf(light)} />
            </g>
          ))}
        </mask>
        {areas.length ? (
          <clipPath id="ambient-areas">
            {areas.map((area, index) => (
              <polygon key={index} points={points(area)} />
            ))}
          </clipPath>
        ) : null}
        <mask id="darkness-cut" maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={height}>
          <rect width={width} height={height} fill="#fff" />
          {areaCut > 0 ? areas.map((area, index) => <polygon key={`ambient-${index}`} points={points(area)} fill="#000" fillOpacity={areaCut} />) : null}
          {lights.map((light, index) => (
            <g key={light.id} clipPath={`url(#light-reach-${index})`}>
              <circle cx={light.x} cy={light.y} r={light.dimPx} fill={`url(#light-cut-${index})`} {...animOf(light)} />
            </g>
          ))}
          {seeing.map((item, index) => (
            <circle key={`seeing-${index}`} cx={item.x} cy={item.y} r={item.radiusPx} fill={`url(#seeing-cut-${index})`} clipPath={`url(#seeing-reach-${index})`} />
          ))}
        </mask>
      </defs>
      {image && seeing.length > 0 && felt >= 0.5 ? (
        <image href={image.url} x={image.left} y={image.top} width={image.width} height={image.height} preserveAspectRatio="none" filter="url(#night-grey)" mask="url(#night-grey-area)" />
      ) : null}
      {/* FG's ambient colour over the map where it falls (dusk's orange, moonlight's blue), thinner for the GM. */}
      {tint ? <rect className="ambient-tint" width={width} height={height} fill={tint} fillOpacity={gm ? 0.35 : 0.6} style={{ mixBlendMode: "multiply" }} clipPath={areas.length ? "url(#ambient-areas)" : undefined} /> : null}
      {shade > 0 ? <rect width={width} height={height} fill="#03050a" fillOpacity={shade} mask="url(#darkness-cut)" /> : null}
      <g className="light-glow">
        {lights.map((light, index) => (
          <g key={light.id} clipPath={`url(#light-reach-${index})`}>
            <circle
              cx={light.x}
              cy={light.y}
              r={light.dimPx}
              fill={`url(#light-glow-${index})`}
              // FG's light animation: the glow and darkness falloff gently flicker, pulse or flash, faster with Speed.
              {...animOf(light)}
            />
            {darkness < 0.35 && light.brightPx > 0 ? (
              <circle cx={light.x} cy={light.y} r={light.brightPx} fill="none" stroke={light.color} strokeOpacity={0.32} strokeWidth={2} />
            ) : null}
            {darkness < 0.35 && light.dimPx > light.brightPx ? (
              <circle cx={light.x} cy={light.y} r={light.dimPx} fill="none" stroke={light.color} strokeOpacity={0.2} strokeWidth={1.5} strokeDasharray="8 6" />
            ) : null}
          </g>
        ))}
      </g>
    </svg>
  );
}
