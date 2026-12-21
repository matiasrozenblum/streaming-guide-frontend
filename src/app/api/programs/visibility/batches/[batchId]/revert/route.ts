import { NextRequest, NextResponse } from 'next/server';
import { requireAccessToken } from '@/utils/auth-server';

// Deshace una operación de visibilidad en bloque, entera o solo algunos canales.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ batchId: string }> }
) {
  try {
    const token = await requireAccessToken(request);
    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { batchId } = await params;
    // Body opcional: { channel_ids } para revertir solo esos canales; vacío revierte todo.
    const body = await request.text();
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL}/programs/visibility/batches/${encodeURIComponent(batchId)}/revert`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body } : {}),
      }
    );
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
