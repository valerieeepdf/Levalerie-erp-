// Pr 11-12 (V-08): el cliente HTTP de Dart no respeta network_security_config,
// así que ApiClient comprueba él mismo a qué servidor puede mandar el login.
import 'package:flutter_test/flutter_test.dart';
import 'package:levalerie_reloj/api/api_client.dart';

void main() {
  group('servidorPermitido', () {
    test('HTTP solo hacia la PC de desarrollo', () {
      expect(servidorPermitido('http://10.0.2.2:3000'), isTrue);
      expect(servidorPermitido('http://localhost:3000'), isTrue);
      expect(servidorPermitido('http://127.0.0.1:3000'), isTrue);
    });

    test('HTTPS hacia cualquier servidor', () {
      expect(servidorPermitido('https://api.levalerie.mx'), isTrue);
      expect(servidorPermitido('https://example.com'), isTrue);
    });

    test('rechaza HTTP hacia otros servidores', () {
      expect(servidorPermitido('http://example.com'), isFalse);
      expect(servidorPermitido('http://192.168.100.15:8099'), isFalse);
      expect(servidorPermitido('http://10.0.2.2.example.com'), isFalse);
      expect(servidorPermitido('http://localhost.evil.com'), isFalse);
    });

    test('rechaza URLs sin servidor u otros esquemas', () {
      expect(servidorPermitido(''), isFalse);
      expect(servidorPermitido('10.0.2.2:3000'), isFalse);
      expect(servidorPermitido('ftp://10.0.2.2'), isFalse);
    });
  });
}
