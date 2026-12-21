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

interface VisibilityBatch {
  id: number;
  is_visible: boolean;
  channel_ids: number[];
  program_ids: number[];
  created_at: string;
  reverted_at: string | null;
}

interface BulkResult {
  batch_id: number | null;
  updated: number;
  program_ids: number[];
}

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
  const [working, setWorking] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const channelName = useMemo(() => {
    const byId = new Map(channels.map((c) => [c.id, c.name]));
    return (id: number) => byId.get(id) ?? `#${id}`;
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

  const handleRevert = async (batchId: number) => {
    setWorking(true);
    try {
      const res = await fetch(`/api/programs/visibility/batches/${batchId}/revert`, { method: 'POST' });
      if (!res.ok) throw new Error(await errorMessage(res, 'No se pudo revertir'));
      const result: BulkResult = await res.json();
      setFeedback({
        severity: 'success',
        message:
          result.updated === 0
            ? 'Operación revertida (los programas ya estaban como antes).'
            : `Operación revertida: ${result.updated} programa${result.updated === 1 ? '' : 's'} restaurado${result.updated === 1 ? '' : 's'}.`,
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
                    {batch.channel_ids.length ? batch.channel_ids.map(channelName).join(', ') : '—'}
                  </TableCell>
                  <TableCell align="right">{batch.program_ids.length}</TableCell>
                  <TableCell>
                    {batch.reverted_at ? (
                      <Chip size="small" label={`Revertida ${formatDate(batch.reverted_at)}`} />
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
                        onClick={() => setConfirmRevert(batch)}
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

      <Dialog open={confirmRevert !== null} onClose={() => !working && setConfirmRevert(null)}>
        <DialogTitle>¿Revertir la operación?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirmRevert &&
              `Se van a volver a ${confirmRevert.is_visible ? 'ocultar' : 'mostrar'} los ${confirmRevert.program_ids.length} programas de esta operación. Los que se hayan cambiado a mano después no se tocan.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmRevert(null)} disabled={working}>
            Cancelar
          </Button>
          <Button
            variant="contained"
            onClick={() => confirmRevert && handleRevert(confirmRevert.id)}
            disabled={working}
          >
            {working ? <CircularProgress size={20} /> : 'Revertir'}
          </Button>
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
