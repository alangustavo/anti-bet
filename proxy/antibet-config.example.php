<?php
// Copy to antibet-config.php OUTSIDE the web root (one or two levels above proxy/ on the server).
return [
  'coingecko_key'     => 'your-coingecko-api-key',
  'cache_dir'         => __DIR__ . '/cache',
  // 64 hex chars: first 32 bytes of the devnet demo sponsor keypair (pays demo fees).
  'demo_sponsor_seed' => '',
];
