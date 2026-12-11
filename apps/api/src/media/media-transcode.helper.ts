import { spawn } from 'node:child_process';

export function checkFfmpegBinaryAvailable(): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { shell: false });
    proc.on('close', (code) => resolve(code === 0));
    proc.on('error', () => resolve(false));
  });
}

export function runFfmpegAudioTranscode(
  rawLocalPath: string,
  convertedLocalPath: string,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const proc = spawn(
      'ffmpeg',
      [
        '-y',
        '-threads',
        '1',
        '-i',
        rawLocalPath,
        '-map',
        '0:a:0',
        '-vn',
        '-sn',
        '-dn',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-ac',
        '1',
        '-fs',
        '10485760',
        convertedLocalPath,
      ],
      { shell: false },
    );

    // DRAIN stderr and stdout to prevent deadlock on large recordings (P1-03)
    proc.stdout.on('data', () => {});
    proc.stderr.on('data', () => {});

    let killed = false;
    let killTimer: NodeJS.Timeout | null = null;
    const timer = setTimeout(() => {
      killed = true;
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 2000);
      reject(new Error('ffmpeg timed out after 60s'));
    }, 60000);

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (killed) return;
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (killed) return;
      reject(err);
    });
  });
}
