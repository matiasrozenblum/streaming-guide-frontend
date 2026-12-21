"use client";

import {
  Alert,
  Box,
  Card,
  CardContent,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { RecapFunnel as Funnel, RecapFunnelBreakdown } from "@/services/analytics";
import { PLACA_LABELS, type PlacaKind } from "@/components/wrapped/placas/Placa";
import { SERIES } from "./palette";

/** What each step counts, for the line under its name. */
const STEP_HINTS: Record<string, string> = {
  viewed: "Cargó la página o pantalla con sesión iniciada",
  had_data: "Le tocó un resumen, no la pantalla de “todavía no”",
  interacted: "Deslizó o miró una placa, cambió de período o tocó compartir",
  tried_share: "Tocó un botón de compartir, aunque después cancelara",
  shared: "La placa o el link salió: compartida, descargada o copiada",
};

const KEY_LABELS: Record<string, string> = {
  // recap_view state
  data: "Con resumen",
  empty: "Sin datos todavía",
  error: "Error al cargar",
  // recap_share outcome
  shared: "Compartió",
  saved: "Descargó",
  copied: "Copió el link",
  fallback: "Se descargó (no se pudo compartir)",
  cancelled: "Canceló",
  missing: "La app de destino no está instalada",
  // recap_share target
  link: "Compartir (web)",
  download: "Descargar (web)",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  x: "X",
  facebook: "Facebook",
  more: "Más opciones",
  desconocido: "Sin dato",
};

const keyLabel = (key: string): string =>
  PLACA_LABELS[key as PlacaKind] ?? KEY_LABELS[key] ?? key;

const pct = (part: number, whole: number): string =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

function Steps({ funnel }: { funnel: Funnel }) {
  const top = funnel.steps[0]?.people ?? 0;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {funnel.steps.map((step, index) => {
        const previous = index > 0 ? funnel.steps[index - 1].people : null;
        // Bars are against the first step, so their lengths compare honestly;
        // the step-to-step rate is printed instead of drawn.
        const width = top > 0 ? (step.people / top) * 100 : 0;
        return (
          <Box key={step.id}>
            <Box
              sx={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: 2,
                mb: 0.5,
              }}
            >
              <Box>
                <Typography variant="subtitle2">{step.label}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {STEP_HINTS[step.id]}
                </Typography>
              </Box>
              <Box sx={{ textAlign: "right", flexShrink: 0 }}>
                <Typography
                  variant="h6"
                  component="span"
                  sx={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {step.people.toLocaleString("es-AR")}
                </Typography>
                {previous !== null && (
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ display: "block" }}
                  >
                    {pct(step.people, previous)} del paso anterior
                  </Typography>
                )}
              </Box>
            </Box>
            <Box
              sx={{
                height: 10,
                borderRadius: 1,
                bgcolor: "divider",
                overflow: "hidden",
              }}
            >
              <Box
                sx={{
                  height: "100%",
                  width: `${width}%`,
                  // Keep a sliver for a non-zero step so it never reads as empty.
                  minWidth: step.people > 0 ? 4 : 0,
                  bgcolor: SERIES[0],
                  borderRadius: 1,
                }}
              />
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

function Figure({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="body2" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="h4" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {value.toLocaleString("es-AR")}
        </Typography>
        {hint && (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        )}
      </CardContent>
    </Card>
  );
}

function Breakdown({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: RecapFunnelBreakdown[];
  empty: string;
}) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Typography variant="subtitle1" sx={{ mb: 1 }}>
          {title}
        </Typography>
        {rows.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {empty}
          </Typography>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell />
                <TableCell align="right">Personas</TableCell>
                <TableCell align="right">Eventos</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.key}>
                  <TableCell>{keyLabel(row.key)}</TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {row.people.toLocaleString("es-AR")}
                  </TableCell>
                  <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums" }}>
                    {row.events.toLocaleString("es-AR")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

const grid = {
  display: "grid",
  gap: 2,
  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", md: "repeat(4, 1fr)" },
} as const;

/**
 * How far people get in Mi resumen. Counts people, not taps: the account when
 * there is a session, the install otherwise.
 */
export function RecapFunnel({
  funnel,
  loading,
}: {
  funnel: Funnel | null;
  loading: boolean;
}) {
  if (loading || !funnel) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <Skeleton variant="rounded" height={320} />
        <Box sx={grid}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={116} />
          ))}
        </Box>
      </Box>
    );
  }

  const truncated =
    funnel.retained_since !== null && funnel.from < funnel.retained_since;

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {truncated && (
        <Alert severity="info">
          El embudo se calcula sobre eventos crudos, que se guardan{" "}
          {funnel.retention_days} días: este rango arranca el{" "}
          {funnel.retained_since}, no el {funnel.from}.
        </Alert>
      )}
      <Alert severity="info" variant="outlined">
        La app suma sus eventos desde la versión 1.2.0. Hasta que esa versión
        esté publicada y la gente actualice, estos números son casi todos de la
        web.
      </Alert>

      <Card variant="outlined">
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Embudo de Mi resumen
          </Typography>
          <Steps funnel={funnel} />
        </CardContent>
      </Card>

      <Box sx={grid}>
        <Figure
          label="Aperturas con sesión"
          value={funnel.visits.signed_in}
          hint="Personas distintas que entraron a Mi resumen (web y app)"
        />
        <Figure
          label="Aperturas sin sesión"
          value={funnel.visits.anonymous}
          hint="Dispositivos distintos; ven la presentación, no un resumen"
        />
        <Figure
          label="Empezaron a registrarse"
          value={funnel.signed_out.signup_clicked}
          hint={`De ${funnel.signed_out.viewed.toLocaleString("es-AR")} que vieron la presentación · ${funnel.signed_out.signup_completed.toLocaleString("es-AR")} terminaron`}
        />
        <Figure
          label="Abrieron desde el push"
          value={funnel.push_opened}
          hint={`${funnel.period_changes.people.toLocaleString("es-AR")} cambiaron de período`}
        />
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", md: "repeat(2, 1fr)" },
        }}
      >
        <Breakdown
          title="Qué encontraron al abrir"
          rows={funnel.views_by_state}
          empty="Todavía no hay aperturas registradas."
        />
        <Breakdown
          title="Placas que miraron"
          rows={funnel.placas}
          empty="Nadie deslizó ni pasó el mouse por una placa en este rango."
        />
        <Breakdown
          title="Cómo terminó cada intento de compartir"
          rows={funnel.share_outcomes}
          empty="Nadie tocó compartir en este rango."
        />
        <Breakdown
          title="Botón que tocaron"
          rows={funnel.share_targets}
          empty="Nadie tocó compartir en este rango."
        />
      </Box>
    </Box>
  );
}
