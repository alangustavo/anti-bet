<?php
// Ed25519 (RFC 8032) em PHP puro, com BCMath. A Hostinger não oferece sodium nem Ed25519 no OpenSSL,
// e a carteira patrocinadora da demo precisa assinar transações Solana no servidor.
// Assina (patrocinadora) e verifica (login dos jogadores na liga). Não é otimizado: alguns
// milissegundos por operação bastam aqui.
declare(strict_types=1);

final class Ed25519
{
    private const P = '57896044618658097711785492504343953926634992332820282019728792003956564819949';
    private const L = '7237005577332262213973186563042994240857116359379907606001950938285454250989';
    private const D = '37095705934669439343138083508754565189542113879843219016388785533085940283555';
    private const BX = '15112221349535400772501151409588531511454012693041857206046113283949847762202';
    private const BY = '46316835694926478169428394003475163141307993866256225615783033603165251855960';

    /** Par de chaves a partir da semente de 32 bytes: [chave pública de 32 bytes, escalar a, prefixo]. */
    public static function fromSeed(string $seed): array
    {
        if (strlen($seed) !== 32) throw new InvalidArgumentException('semente precisa de 32 bytes');
        $h = hash('sha512', $seed, true);
        $a = substr($h, 0, 32);
        $a[0] = chr(ord($a[0]) & 248);
        $a[31] = chr((ord($a[31]) & 127) | 64);
        $scalar = self::fromLe($a);
        return [self::encode(self::mul($scalar)), $scalar, substr($h, 32, 32)];
    }

    public static function publicKey(string $seed): string
    {
        if (function_exists('sodium_crypto_sign_seed_keypair')) {
            return sodium_crypto_sign_publickey(sodium_crypto_sign_seed_keypair($seed));
        }
        return self::fromSeed($seed)[0];
    }

    public static function sign(string $message, string $seed): string
    {
        // Com a extensão sodium ativa (hPanel > PHP > Extensões), usa a implementação nativa.
        if (function_exists('sodium_crypto_sign_detached')) {
            return sodium_crypto_sign_detached($message, sodium_crypto_sign_secretkey(sodium_crypto_sign_seed_keypair($seed)));
        }
        [$pub, $a, $prefix] = self::fromSeed($seed);
        $r = bcmod(self::fromLe(hash('sha512', $prefix . $message, true)), self::L);
        $R = self::encode(self::mul($r));
        $k = bcmod(self::fromLe(hash('sha512', $R . $pub . $message, true)), self::L);
        $S = bcmod(bcadd($r, bcmul($k, $a)), self::L);
        return $R . self::toLe($S, 32);
    }

    /** Confere uma assinatura Ed25519 (64 bytes) de `$message` pela chave pública de 32 bytes. */
    public static function verify(string $sig, string $message, string $pub): bool
    {
        if (strlen($sig) !== 64 || strlen($pub) !== 32) return false;
        if (function_exists('sodium_crypto_sign_verify_detached')) {
            return sodium_crypto_sign_verify_detached($sig, $message, $pub);
        }
        $R = self::decode(substr($sig, 0, 32));
        $A = self::decode($pub);
        if ($R === null || $A === null) return false;
        $S = self::fromLe(substr($sig, 32, 32));
        if (bccomp($S, self::L) >= 0) return false;
        $k = bcmod(self::fromLe(hash('sha512', substr($sig, 0, 32) . $pub . $message, true)), self::L);
        // [S]B == R + [k]A
        return self::encode(self::mul($S)) === self::encode(self::add($R, self::mulPoint($k, $A)));
    }

    // ---------------------------------------------------------------- aritmética

    private static function m(string $x): string
    {
        $r = bcmod($x, self::P);
        return $r[0] === '-' ? bcadd($r, self::P) : $r;
    }

    private static function inv(string $x): string
    {
        return bcpowmod($x, bcsub(self::P, '2'), self::P);
    }

    /** Soma em coordenadas estendidas (a = -1), fórmula unificada: serve também para dobrar. */
    private static function add(array $p, array $q): array
    {
        [$x1, $y1, $z1, $t1] = $p;
        [$x2, $y2, $z2, $t2] = $q;
        $a = self::m(bcmul(bcsub($y1, $x1), bcsub($y2, $x2)));
        $b = self::m(bcmul(bcadd($y1, $x1), bcadd($y2, $x2)));
        $c = self::m(bcmul(bcmul($t1, bcmul('2', self::D)), $t2));
        $d = self::m(bcmul(bcmul($z1, '2'), $z2));
        $e = bcsub($b, $a);
        $f = bcsub($d, $c);
        $g = bcadd($d, $c);
        $h = bcadd($b, $a);
        return [self::m(bcmul($e, $f)), self::m(bcmul($g, $h)), self::m(bcmul($f, $g)), self::m(bcmul($e, $h))];
    }

    /** Escalar × ponto base. */
    private static function mul(string $k): array
    {
        $q = ['0', '1', '1', '0'];
        $p = [self::BX, self::BY, '1', self::m(bcmul(self::BX, self::BY))];
        while (bccomp($k, '0') > 0) {
            if (bcmod($k, '2') === '1') $q = self::add($q, $p);
            $p = self::add($p, $p);
            $k = bcdiv($k, '2', 0);
        }
        return $q;
    }

    /** Escalar × ponto qualquer. */
    private static function mulPoint(string $k, array $p): array
    {
        $q = ['0', '1', '1', '0'];
        while (bccomp($k, '0') > 0) {
            if (bcmod($k, '2') === '1') $q = self::add($q, $p);
            $p = self::add($p, $p);
            $k = bcdiv($k, '2', 0);
        }
        return $q;
    }

    /** Ponto comprimido (32 bytes) para coordenadas estendidas; null se não estiver na curva. */
    private static function decode(string $s): ?array
    {
        $sign = ord($s[31]) >> 7;
        $s[31] = chr(ord($s[31]) & 127);
        $y = self::fromLe($s);
        if (bccomp($y, self::P) >= 0) return null;
        $yy = self::m(bcmul($y, $y));
        $u = self::m(bcsub($yy, '1'));
        $v = self::m(bcadd(bcmul(self::D, $yy), '1'));
        $x2 = self::m(bcmul($u, self::inv($v)));
        $x = bcpowmod($x2, bcdiv(bcadd(self::P, '3'), '8', 0), self::P);
        if (self::m(bcsub(bcmul($x, $x), $x2)) !== '0') {
            $x = self::m(bcmul($x, bcpowmod('2', bcdiv(bcsub(self::P, '1'), '4', 0), self::P)));
            if (self::m(bcsub(bcmul($x, $x), $x2)) !== '0') return null;
        }
        if ($x === '0' && $sign === 1) return null;
        if ((int)bcmod($x, '2') !== $sign) $x = self::m(bcsub(self::P, $x));
        return [$x, $y, '1', self::m(bcmul($x, $y))];
    }

    private static function encode(array $pt): string
    {
        $zi = self::inv($pt[2]);
        $x = self::m(bcmul($pt[0], $zi));
        $y = self::m(bcmul($pt[1], $zi));
        $out = self::toLe($y, 32);
        if (bcmod($x, '2') === '1') $out[31] = chr(ord($out[31]) | 128);
        return $out;
    }

    private static function fromLe(string $bytes): string
    {
        $n = '0';
        for ($i = strlen($bytes) - 1; $i >= 0; $i--) $n = bcadd(bcmul($n, '256'), (string)ord($bytes[$i]));
        return $n;
    }

    private static function toLe(string $n, int $len): string
    {
        $out = '';
        for ($i = 0; $i < $len; $i++) {
            $out .= chr((int)bcmod($n, '256'));
            $n = bcdiv($n, '256', 0);
        }
        return $out;
    }
}
