'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSessionContext } from '@/contexts/SessionContext';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { Undo as UndoIcon, VisibilityOff } from '@mui/icons-material';
import { Channel } from '@/types/channel';

interface BatchChannel {
  /** null: programas de una operación vieja que ya no existen o no tienen canal. */
  channel_id: number | null;
  /** Programas que cambió la operación en ese canal (0 = no tenía nada que cambiar). */
  program_count: number;
  reverted_count: number;
  reverted_at: string | null;
}

interface VisibilityBatch {
  id: number;
  is_visible: boolean;
  channel_ids: number[];
  program_ids: number[];
  created_at: string;
  reverted_at: string | null;
  // Desde el backend 1.50.0; con uno anterior no vienen y se revierte todo junto.
  status?: 'active' | 'partial' | 'reverted';
  channels?: BatchChannel[];
}

interface BulkResult {
  batch_id: number | null;
  updated: number;
  program_ids: number[];
  fully_reverted?: boolean;
}

/** Canales de la operación que todavía se pueden revertir. */
const pendingChannels = (batch: VisibilityBatch) =>
  (batch.channels ?? []).filter((c) => c.program_count > 0 && !c.reverted_at);

type Feedback = { severity: 'success' | 'error' | 'info'; message: string; undoBatchId?: number };

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'short',
  });

const errorMessage = async (res: Response, fallback: string) => {
  const data = await res.json().catch(() => null);
  return (data && (data.message || data.error)) || fallback;
};

export default function ProgramVisibilityPage() {
  const { status } = useSessionContext();

  const [channels, setChannels] = useState<Channel[]>([]);
  const [batches, setBatches] = useState<VisibilityBatch[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [confirmHide, setConfirmHide] = useState(false);
  const [confirmRevert, setConfirmRevert] = useState<VisibilityBatch | null>(null);
  // Canales marcados en el diálogo de revertir (solo ids reales; null no se puede pedir suelto).
  const [revertSelection, setRevertSelection] = useState<Set<number>>(new Set());
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const channelName = useMemo(() => {
    const byId = new Map(channels.map((c) => [c.id, c.name]));
    return (id: number | null) =>
      id === null ? 'Programas sin canal' : (byId.get(id) ?? `#${id}`);
  }, [channels]);

  const fetchBatches = useCallback(async () => {
    const res = await fetch('/api/programs/visibility/batches', { cache: 'no-store' });
    if (!res.ok) throw new Error(await errorMessage(res, 'Error al cargar el historial'));
    setBatches(await res.json());
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    (async () => {
      try {
        const res = await fetch('/api/channels');
        if (!res.ok) throw new Error('Error al cargar los canales');
        setChannels(await res.json());
        await fetchBatches();
      } catch (err) {
        setFeedback({ severity: 'error', message: err instanceof Error ? err.message : 'Error al cargar' });
      } finally {
        setLoading(false);
      }
    })();
  }, [status, fetchBatches]);

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleHide = async () => {
    setWorking(true);
    try {
      const res = await fetch('/api/programs/visibility', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_visible: false, channel_ids: [...selected] }),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'No se pudieron ocultar los programas'));
      const result: BulkResult = await res.json();
      setSelected(new Set());
      setFeedback(
        result.updated === 0
          ? { severity: 'info', message: 'Esos canales no tenían programas visibles: no se cambió nada.' }
          : {
              severity: 'success',
              message: `Se ocultaron ${result.updated} programa${result.updated === 1 ? '' : 's'}.`,
              undoBatchId: result.batch_id ?? undefined,
            }
      );
      await fetchBatches();
    } catch (err) {
      setFeedback({ severity: 'error', message: err instanceof Error ? err.message : 'Error' });
    } finally {
      setWorking(false);
      setConfirmHide(false);
    }
  };

  const openRevert = (batch: VisibilityBatch) => {
    setRevertSelection(
      new Set(
        pendingChannels(batch)
          .map((c) => c.channel_id)
          .filter((id): id is number => id !== null)
      )
    );
    setConfirmRevert(batch);
  };

  /** Sin `channelIds` revierte todo lo pendiente de la operación. */
  const handleRevert = async (batchId: number, channelIds?: number[]) => {
    setWorking(true);
    try {
      const res = await fetch(`/api/programs/visibility/batches/${batchId}/revert`, {
        method: 'POST',
        ...(channelIds
          ? {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ channel_ids: channelIds }),
            }
          : {}),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'No se pudo revertir'));
      const result: BulkResult = await res.json();
      const restored =
        result.updated === 0
          ? 'los programas ya estaban como antes'
          : `${result.updated} programa${result.updated === 1 ? '' : 's'} restaurado${result.updated === 1 ? '' : 's'}`;
      setFeedback({
        severity: 'success',
        message:
          result.fully_reverted === false
            ? `Canales revertidos: ${restored}. El resto de la operación sigue activa.`
            : `Operación revertida: ${restored}.`,
      });
      await fetchBatches();
    } catch (err) {
      setFeedback({ severity: 'error', message: err instanceof Error ? err.message : 'Error' });
      await fetchBatches().catch(() => undefined);
    } finally {
      setWorking(false);
      setConfirmRevert(null);
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" p={4}>
        <CircularProgress />
      </Box>
    );
  }

  const selectedNames = [...selected].map(channelName);

  return (
    <Box>
      <Typography variant="h4" gutterBottom>
        Pausar programación
      </Typography>
      <Typography variant="body1" color="text.secondary" sx={{ mb: 3, maxWidth: 760 }}>
        Oculta todos los programas de los canales elegidos. Los canales siguen apareciendo en la
        grilla, pero vacíos. Los programas que ya estaban ocultos no se tocan, y cada operación
        queda en el historial para poder revertirla.
      </Typography>

      <Paper sx={{ p: 2, mb: 4 }}>
        <Typography variant="h6" gutterBottom>
          Canales
        </Typography>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' },
            mb: 2,
          }}
        >
          {channels.map((channel) => (
            <FormControlLabel
              key={channel.id}
              control={
                <Checkbox checked={selected.has(channel.id)} onChange={() => toggle(channel.id)} />
              }
              label={
                <Stack direction="row" spacing={1} alignItems="center">
                  <span>{channel.name}</span>
                  {channel.is_visible === false && <Chip size="small" label="canal oculto" />}
                </Stack>
              }
            />
          ))}
        </Box>
        <Stack direction="row" spacing={2}>
          <Button
            variant="contained"
            color="warning"
            startIcon={<VisibilityOff />}
            disabled={selected.size === 0 || working}
            onClick={() => setConfirmHide(true)}
          >
            Ocultar programas{selected.size > 0 ? ` (${selected.size} canal${selected.size === 1 ? '' : 'es'})` : ''}
          </Button>
          {selected.size > 0 && (
            <Button onClick={() => setSelected(new Set())} disabled={working}>
              Limpiar selección
            </Button>
          )}
        </Stack>
      </Paper>

      <Typography variant="h6" gutterBottom>
        Historial
      </Typography>
      {batches.length === 0 ? (
        <Typography color="text.secondary">Todavía no hay operaciones.</Typography>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Fecha</TableCell>
                <TableCell>Acción</TableCell>
                <TableCell>Canales</TableCell>
                <TableCell align="right">Programas</TableCell>
                <TableCell>Estado</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {batches.map((batch) => (
                <TableRow key={batch.id}>
                  <TableCell>{formatDate(batch.created_at)}</TableCell>
                  <TableCell>{batch.is_visible ? 'Mostró' : 'Ocultó'}</TableCell>
                  <TableCell>
                    {batch.channels?.length
                      ? batch.channels.map((c, i) => (
                          <span key={c.channel_id ?? 'none'}>
                            {i > 0 && ', '}
                            <Box
                              component="span"
                              sx={
                                c.reverted_at && !batch.reverted_at
                                  ? { textDecoration: 'line-through', color: 'text.secondary' }
                                  : undefined
                              }
                            >
                              {channelName(c.channel_id)}
                            </Box>
                          </span>
                        ))
                      : batch.channel_ids.length
                        ? batch.channel_ids.map(channelName).join(', ')
                        : '—'}
                  </TableCell>
                  <TableCell align="right">{batch.program_ids.length}</TableCell>
                  <TableCell>
                    {batch.reverted_at ? (
                      <Chip size="small" label={`Revertida ${formatDate(batch.reverted_at)}`} />
                    ) : batch.status === 'partial' ? (
                      <Chip
                        size="small"
                        color="info"
                        label={`Parcial (${(batch.channels ?? []).filter((c) => c.reverted_at).length} de ${(batch.channels ?? []).filter((c) => c.program_count > 0).length} canales revertidos)`}
                      />
                    ) : (
                      <Chip size="small" color={batch.is_visible ? 'success' : 'warning'} label="Activa" />
                    )}
                  </TableCell>
                  <TableCell align="right">
                    {!batch.reverted_at && (
                      <Button
                        size="small"
                        startIcon={<UndoIcon />}
                        disabled={working}
                        onClick={() => openRevert(batch)}
                      >
                        Revertir
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={confirmHide} onClose={() => !working && setConfirmHide(false)}>
        <DialogTitle>¿Ocultar los programas?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Se van a ocultar todos los programas visibles de: <strong>{selectedNames.join(', ')}</strong>.
            Los canales siguen en la grilla, vacíos. Podés revertirlo desde el historial.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmHide(false)} disabled={working}>
            Cancelar
          </Button>
          <Button color="warning" variant="contained" onClick={handleHide} disabled={working}>
            {working ? <CircularProgress size={20} /> : 'Ocultar'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={confirmRevert !== null}
        onClose={() => !working && setConfirmRevert(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>¿Revertir la operación?</DialogTitle>
        <DialogContent>
          {confirmRevert && (() => {
            const pending = pendingChannels(confirmRevert);
            const verb = confirmRevert.is_visible ? 'ocultar' : 'mostrar';
            // Backend anterior a 1.50.0 o una sola opción posible: sin elegir canales.
            if (pending.length <= 1) {
              return (
                <DialogContentText>
                  {`Se van a volver a ${verb} los programas pendientes de esta operación. Los que se hayan cambiado a mano después no se tocan.`}
                </DialogContentText>
              );
            }
            const pendingIds = pending
              .map((c) => c.channel_id)
              .filter((id): id is number => id !== null);
            const allSelected = pendingIds.every((id) => revertSelection.has(id));
            return (
              <>
                <DialogContentText sx={{ mb: 1 }}>
                  {`Elegí qué canales volver a ${verb}. Los programas que se hayan cambiado a mano después no se tocan.`}
                </DialogContentText>
                <Stack>
                  {(confirmRevert.channels ?? []).map((c) => {
                    const done = Boolean(c.reverted_at);
                    const empty = c.program_count === 0;
                    const isNull = c.channel_id === null;
                    const checked = isNull
                      ? !done && !empty && allSelected
                      : !done && !empty && revertSelection.has(c.channel_id as number);
                    const detail = done
                      ? 'ya revertido'
                      : empty
                        ? 'sin cambios'
                        : `${c.program_count} programa${c.program_count === 1 ? '' : 's'}`;
                    return (
                      <FormControlLabel
                        key={c.channel_id ?? 'none'}
                        disabled={done || empty || isNull || working}
                        control={
                          <Checkbox
                            checked={checked}
                            onChange={() =>
                              setRevertSelection((prev) => {
                                const next = new Set(prev);
                                const id = c.channel_id as number;
                                if (next.has(id)) next.delete(id);
                                else next.add(id);
                                return next;
                              })
                            }
                          />
                        }
                        label={`${channelName(c.channel_id)} (${detail})`}
                      />
                    );
                  })}
                </Stack>
                {pending.some((c) => c.channel_id === null) && (
                  <Typography variant="caption" color="text.secondary">
                    &quot;Programas sin canal&quot; solo se revierte junto con todos los demás.
                  </Typography>
                )}
              </>
            );
          })()}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRevert(null)} disabled={working}>
            Cancelar
          </Button>
          {(() => {
            if (!confirmRevert) return null;
            const pending = pendingChannels(confirmRevert);
            const pendingIds = pending
              .map((c) => c.channel_id)
              .filter((id): id is number => id !== null);
            const chosen = pendingIds.filter((id) => revertSelection.has(id));
            // Todos los pendientes marcados (o no hay para elegir): revertir todo, sin body.
            const all = pending.length <= 1 || chosen.length === pendingIds.length;
            return (
              <Button
                variant="contained"
                onClick={() => handleRevert(confirmRevert.id, all ? undefined : chosen)}
                disabled={working || (!all && chosen.length === 0)}
              >
                {working ? (
                  <CircularProgress size={20} />
                ) : all ? (
                  'Revertir todo'
                ) : (
                  `Revertir ${chosen.length} canal${chosen.length === 1 ? '' : 'es'}`
                )}
              </Button>
            );
          })()}
        </DialogActions>
      </Dialog>

      <Snackbar
        open={feedback !== null}
        autoHideDuration={feedback?.undoBatchId ? 15000 : 6000}
        onClose={() => setFeedback(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {feedback ? (
          <Alert
            severity={feedback.severity}
            onClose={() => setFeedback(null)}
            action={
              feedback.undoBatchId ? (
                <Button
                  color="inherit"
                  size="small"
                  disabled={working}
                  onClick={() => {
                    const id = feedback.undoBatchId!;
                    setFeedback(null);
                    void handleRevert(id);
                  }}
                >
                  Deshacer
                </Button>
              ) : undefined
            }
          >
            {feedback.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Box>
  );
}
