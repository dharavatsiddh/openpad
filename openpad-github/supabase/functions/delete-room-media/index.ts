import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const respond = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' });

  let payload: { room_code?: unknown; object_path?: unknown };
  try {
    payload = await request.json();
  } catch {
    return respond(400, { error: 'Invalid request body' });
  }

  const roomCode = typeof payload.room_code === 'string' ? payload.room_code.trim().toLowerCase() : '';
  const objectPath = typeof payload.object_path === 'string' ? payload.object_path : '';
  if (!roomCode || roomCode.length > 48 || !objectPath || objectPath.length > 1024) {
    return respond(400, { error: 'Room code and file path are required' });
  }
  if (!objectPath.startsWith(`${encodeURIComponent(roomCode)}/`)) {
    return respond(403, { error: 'File does not belong to this room' });
  }

  const projectUrl = Deno.env.get('SUPABASE_URL');
  const secretKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    ?? JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
  if (!projectUrl || !secretKey) return respond(500, { error: 'Storage deletion is not configured' });

  const admin = createClient(projectUrl, secretKey, { auth: { persistSession: false } });
  const { data: room, error: roomError } = await admin
    .from('rooms')
    .select('content')
    .eq('code', roomCode)
    .maybeSingle();
  if (roomError) return respond(500, { error: 'Could not verify room media' });
  const belongsToRoom = Array.isArray(room?.content?.files)
    && room.content.files.some((file: { path?: unknown }) => file?.path === objectPath);
  if (!belongsToRoom) return respond(404, { error: 'File was not found in this room' });

  const { error: deleteError } = await admin.storage.from('room-media').remove([objectPath]);
  if (deleteError) return respond(500, { error: deleteError.message });
  return respond(200, { deleted: true });
});
