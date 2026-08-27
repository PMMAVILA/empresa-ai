<?php

declare(strict_types=1);

require dirname(__DIR__) . '/vendor/autoload.php';

use EmpresaAi\Greenter\EmisionController;

header('Content-Type: application/json; charset=utf-8');

// Autenticación interna Next.js <-> microservicio. Este servicio no
// es de cara al público — nadie más debería poder pedirle que firme
// documentos tributarios a nombre de una empresa. Token compartido
// simple (no OAuth: son dos servicios propios hablando entre sí).
$tokenEsperado = getenv('GREENTER_SERVICE_TOKEN') ?: '';
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if ($tokenEsperado === '' || $auth !== "Bearer $tokenEsperado") {
    http_response_code(401);
    echo json_encode(['error' => 'no autorizado']);
    exit;
}

$ruta = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);

if ($ruta === '/salud') {
    echo json_encode(['ok' => true]);
    exit;
}

$rutasValidas = ['/emitir', '/firmar', '/consultar-ticket', '/anular'];
if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !in_array($ruta, $rutasValidas, true)) {
    http_response_code(404);
    echo json_encode(['error' => 'ruta no encontrada']);
    exit;
}

$crudo = file_get_contents('php://input');
$payload = json_decode($crudo ?: '', true);

if (!is_array($payload)) {
    http_response_code(400);
    echo json_encode(['error' => 'body no es JSON válido']);
    exit;
}

$controller = new EmisionController();
$resultado = match ($ruta) {
    '/consultar-ticket' => $controller->consultarTicket($payload),
    '/anular' => $controller->anular($payload),
    default => $controller->emitir($payload, soloFirmar: $ruta === '/firmar'),
};

echo json_encode($resultado);
