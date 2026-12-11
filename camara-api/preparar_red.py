"""Crear certificados locales fuera del repositorio, una sola vez."""
import argparse
import ipaddress
import plistlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID


def renew(folder):
    target = folder / 'tls'
    cert = x509.load_pem_x509_certificate((target/'servidor.pem').read_bytes())
    now = datetime.now(timezone.utc)
    if cert.not_valid_after_utc > now + timedelta(days=30):
        return False
    ca = x509.load_pem_x509_certificate((target/'ca.pem').read_bytes())
    ca_key = serialization.load_pem_private_key((target/'ca-key.pem').read_bytes(), password=None)
    key = serialization.load_pem_private_key((target/'servidor-key.pem').read_bytes(), password=None)
    builder = (x509.CertificateBuilder().subject_name(cert.subject).issuer_name(ca.subject).public_key(key.public_key())
               .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1))
               .not_valid_after(min(now+timedelta(days=365), ca.not_valid_after_utc)))
    for extension in cert.extensions:
        builder = builder.add_extension(extension.value, extension.critical)
    updated = builder.sign(ca_key, hashes.SHA256())
    pending = target/'servidor-renovado.pem'
    pending.write_bytes(updated.public_bytes(serialization.Encoding.PEM))
    pending.replace(target/'servidor.pem')
    return True


def prepare(folder, address):
    target = folder / 'tls'
    target.mkdir(exist_ok=True)
    if (target / 'ca.pem').exists():
        raise ValueError('El certificado ya existe. No reemplazar la confianza instalada en los iPad.')
    now = datetime.now(timezone.utc)
    ca_key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'Marcial Camaras Local')])
    ca = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(ca_key.public_key())
          .serial_number(x509.random_serial_number()).not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=3650))
          .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
          .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), critical=True)
          .add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()), critical=False)
          .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
          .sign(ca_key, hashes.SHA256()))
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    cert = (x509.CertificateBuilder().subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, 'marcial-camaras.local')]))
            .issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now-timedelta(days=1)).not_valid_after(now+timedelta(days=365))
            .add_extension(x509.SubjectAlternativeName([x509.DNSName('marcial-camaras.local'), x509.IPAddress(ipaddress.ip_address(address))]), critical=False)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
            .add_extension(x509.KeyUsage(True, False, True, False, False, False, False, False, False), critical=True)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_key.public_key()), critical=False)
            .sign(ca_key, hashes.SHA256()))
    for label, obj in [('ca', ca), ('servidor', cert)]:
        (target / (label+'.pem')).write_bytes(obj.public_bytes(serialization.Encoding.PEM))
    for label, obj in [('ca', ca_key), ('servidor', key)]:
        (target / (label+'-key.pem')).write_bytes(obj.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    profile = {'PayloadType':'Configuration','PayloadVersion':1,'PayloadIdentifier':'local.marcial.camaras','PayloadUUID':str(uuid.uuid4()),'PayloadDisplayName':'Marcial Cámaras','PayloadDescription':'Certificado para ver las cámaras dentro de Marcial en el Wi-Fi del depósito.',
               'PayloadContent':[{'PayloadType':'com.apple.security.root','PayloadVersion':1,'PayloadIdentifier':'local.marcial.camaras.root','PayloadUUID':str(uuid.uuid4()),'PayloadDisplayName':'Marcial Camaras Local','PayloadContent':ca.public_bytes(serialization.Encoding.DER)}]}
    (target / 'Marcial-Camaras.mobileconfig').write_bytes(plistlib.dumps(profile))
    (folder / 'clave.local.txt').write_text(secrets.token_urlsafe(18))
    print('Certificados y clave privados creados. No se incluyen en Git.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--carpeta', type=Path, required=True)
    parser.add_argument('--ip', required=True)
    args = parser.parse_args()
    prepare(args.carpeta, args.ip)
