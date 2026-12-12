<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$root = dirname(__DIR__);
$directory = $root . '/.cloudflare-assets';
if (!is_dir($directory) && !mkdir($directory)) {
    throw new RuntimeException('Could not create the Cloudflare asset directory.');
}

$files = ['index.html', 'game.js', 'style.css', 'crimson-grove.png'];
foreach (new FilesystemIterator($directory) as $item) {
    if (!in_array($item->getFilename(), $files, true) || !$item->isFile() || $item->isLink()) {
        throw new RuntimeException('Unexpected entry in the Cloudflare asset directory.');
    }
}
foreach ($files as $file) {
    if (!copy($root . '/' . $file, $directory . '/' . $file)) {
        throw new RuntimeException("Could not stage $file.");
    }
}
echo "Prepared " . count($files) . " public assets.\n";
