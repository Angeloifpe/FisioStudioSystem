import { Router } from 'express';
import { z } from 'zod';
import { queryOne, transacao } from '../db';
import { ErroHttp } from '../erros';
import { autenticar, gerarToken, pacienteDe, somente, usuarioDe } from '../middlewares/auth';
import { conferirSenha, gerarHashSenha, precisaRefazer } from '../senha';
import {
  ENVIOS_POR_HORA_IP, ENVIOS_POR_HORA_TELEFONE, ESPERA_REENVIO_SEGUNDOS, TENTATIVAS_MAXIMAS, VALIDADE_MINUTOS,
  codigoConfere, enviarCodigo, gerarCodigo, hashCodigo, modoWhatsApp, normalizarTelefone,
} from '../whatsapp';

export const authRoutes = Router();

const cadastroSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  senha: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres'),
  nome_completo: z.string().trim().min(3, 'Informe o nome completo').max(150),
  cpf: z.string().transform((v) => v.replace(/\D/g, '')).pipe(z.string().length(11, 'CPF deve ter 11 dígitos')),
  data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD'),
  telefone: z.string().trim().min(8).max(20),
  endereco: z.string().trim().max(255).optional(),
  codigo_whatsapp: z.string().trim().regex(/^\d{6}$/, 'O código tem 6 dígitos').optional(),
});

/**
 * Envia o código de confirmação para o WhatsApp informado no cadastro.
 * Com o WhatsApp desligado responde { verificacao: false } e o cadastro segue sem código.
 */
authRoutes.post('/whatsapp/codigo', async (req, res) => {
  if (modoWhatsApp() === 'desligado') {
    res.json({ verificacao: false });
    return;
  }
  const { telefone } = z.object({ telefone: z.string().trim().min(8).max(20) }).parse(req.body);
  const numero = normalizarTelefone(telefone);
  const ip = req.get('cf-connecting-ip') ?? req.ip ?? null;

  const uso = await queryOne(
    `SELECT count(*) FILTER (WHERE telefone = $1)                     AS por_telefone,
            count(*) FILTER (WHERE ip = $2)                           AS por_ip,
            EXTRACT(EPOCH FROM now() - max(criado_em) FILTER (WHERE telefone = $1))::int AS desde_ultimo
       FROM codigos_whatsapp
      WHERE criado_em > now() - interval '1 hour'`,
    [numero, ip],
  );
  if (uso.desde_ultimo !== null && uso.desde_ultimo < ESPERA_REENVIO_SEGUNDOS) {
    const faltam = ESPERA_REENVIO_SEGUNDOS - uso.desde_ultimo;
    res.status(429).json({ erro: `Espere ${faltam} segundos para pedir outro código.`, aguardar_segundos: faltam });
    return;
  }
  if (uso.por_telefone >= ENVIOS_POR_HORA_TELEFONE || uso.por_ip >= ENVIOS_POR_HORA_IP) {
    throw new ErroHttp(429, 'Muitos códigos pedidos. Tente de novo daqui a uma hora.');
  }

  await queryOne(`DELETE FROM codigos_whatsapp WHERE criado_em < now() - interval '1 day'`);
  const codigo = gerarCodigo();
  const registro = await queryOne(
    `INSERT INTO codigos_whatsapp (telefone, codigo_hash, ip, expira_em)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4)) RETURNING id`,
    [numero, hashCodigo(numero, codigo), ip, VALIDADE_MINUTOS],
  );
  try {
    await enviarCodigo(numero, codigo);
  } catch (erro) {
    // Não enviou: o pedido não conta para os limites
    await queryOne('DELETE FROM codigos_whatsapp WHERE id = $1', [registro.id]);
    throw erro;
  }

  res.json({ verificacao: true, validade_minutos: VALIDADE_MINUTOS, reenviar_em_segundos: ESPERA_REENVIO_SEGUNDOS });
});

/**
 * Confere o código do WhatsApp do cadastro. Erro conta tentativa (fora da transação
 * do cadastro, para não ser desfeito). Devolve o id do código, que o cadastro marca
 * como usado na própria transação: se o cadastro falhar (e-mail repetido, por
 * exemplo), o código continua valendo.
 */
async function conferirCodigoDoCadastro(telefone: string, codigo: string | undefined): Promise<number> {
  if (!codigo) throw new ErroHttp(400, 'Digite o código que enviamos para o seu WhatsApp');
  const numero = normalizarTelefone(telefone);
  const ultimo = await queryOne(
    `SELECT id, codigo_hash, tentativas, usado_em, expira_em <= now() AS expirado
       FROM codigos_whatsapp WHERE telefone = $1
      ORDER BY criado_em DESC, id DESC LIMIT 1`,
    [numero],
  );
  if (!ultimo) throw new ErroHttp(400, 'Peça o código pelo WhatsApp antes de criar a conta');
  if (ultimo.usado_em) throw new ErroHttp(400, 'Este código já foi usado. Peça um novo.');
  if (ultimo.expirado) throw new ErroHttp(400, 'Este código expirou. Peça um novo.');
  if (ultimo.tentativas >= TENTATIVAS_MAXIMAS) throw new ErroHttp(400, 'Muitas tentativas erradas. Peça um novo código.');

  if (!codigoConfere(numero, codigo, ultimo.codigo_hash)) {
    const r = await queryOne(
      'UPDATE codigos_whatsapp SET tentativas = tentativas + 1 WHERE id = $1 RETURNING tentativas',
      [ultimo.id],
    );
    const restantes = TENTATIVAS_MAXIMAS - (r?.tentativas ?? TENTATIVAS_MAXIMAS);
    throw new ErroHttp(400, restantes > 0
      ? `Código incorreto. Você ainda pode tentar ${restantes} ${restantes === 1 ? 'vez' : 'vezes'}.`
      : 'Código incorreto. Peça um novo código.');
  }
  return Number(ultimo.id);
}

/** Pré-cadastro do paciente: entra como AGUARDANDO_AVALIACAO, sem aprovação. */
authRoutes.post('/cadastro', async (req, res) => {
  const dados = cadastroSchema.parse(req.body);
  const confirmarWhatsApp = modoWhatsApp() !== 'desligado';
  const codigoId = confirmarWhatsApp ? await conferirCodigoDoCadastro(dados.telefone, dados.codigo_whatsapp) : null;
  const senhaHash = await gerarHashSenha(dados.senha);

  const { usuarioId, pacienteId } = await transacao(async (c) => {
    if (codigoId !== null) {
      const usado = await c.query(
        'UPDATE codigos_whatsapp SET usado_em = now() WHERE id = $1 AND usado_em IS NULL RETURNING id',
        [codigoId],
      );
      if (usado.rowCount === 0) throw new ErroHttp(400, 'Este código já foi usado. Peça um novo.');
    }
    const u = await c.query(
      `INSERT INTO usuarios (email, senha_hash, papel) VALUES ($1, $2, 'PACIENTE') RETURNING id`,
      [dados.email, senhaHash],
    );
    const p = await c.query(
      `INSERT INTO pacientes (usuario_id, nome_completo, cpf, data_nascimento, telefone, endereco, telefone_verificado_em)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END) RETURNING id`,
      [u.rows[0].id, dados.nome_completo, dados.cpf, dados.data_nascimento, dados.telefone, dados.endereco ?? null, codigoId !== null],
    );
    // Avisa a cliente que chegou um paciente novo
    await c.query(`SELECT fn_notificar_paciente('CADASTRO_NOVO', $1)`, [p.rows[0].id]);
    return { usuarioId: u.rows[0].id as string, pacienteId: p.rows[0].id as string };
  });

  const token = gerarToken({ id: usuarioId, papel: 'PACIENTE', pacienteId });
  res.status(201).json({ token, papel: 'PACIENTE', paciente_id: pacienteId, situacao: 'AGUARDANDO_AVALIACAO' });
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  senha: z.string().min(1),
});

authRoutes.post('/login', async (req, res) => {
  const { email, senha } = loginSchema.parse(req.body);

  const usuario = await queryOne(
    `SELECT u.id, u.senha_hash, u.papel, u.ativo, u.senha_temporaria_expira_em,
            p.id AS paciente_id, p.situacao
       FROM usuarios u
       LEFT JOIN pacientes p ON p.usuario_id = u.id
      WHERE u.email = $1`,
    [email],
  );

  if (!usuario || !(await conferirSenha(senha, usuario.senha_hash))) {
    throw new ErroHttp(401, 'E-mail ou senha incorretos');
  }
  if (precisaRefazer(usuario.senha_hash)) {
    // Senha antiga (bcrypt): regrava no formato novo, já que a senha foi conferida
    await queryOne('UPDATE usuarios SET senha_hash = $2 WHERE id = $1 RETURNING id', [usuario.id, await gerarHashSenha(senha)]);
  }
  if (!usuario.ativo) {
    throw new ErroHttp(403, 'Conta desativada; procure a clínica');
  }

  const expiraEm: Date | null = usuario.senha_temporaria_expira_em;
  if (expiraEm && expiraEm.getTime() < Date.now()) {
    throw new ErroHttp(401, 'Sua senha temporária expirou; peça uma nova à clínica');
  }
  const trocarSenha = expiraEm !== null;

  const token = gerarToken({ id: usuario.id, papel: usuario.papel, pacienteId: usuario.paciente_id, trocarSenha });
  res.json({
    token,
    papel: usuario.papel,
    paciente_id: usuario.paciente_id,
    situacao: usuario.situacao,
    trocar_senha: trocarSenha,
  });
});

const trocaSenhaSchema = z.object({
  senha_atual: z.string().min(1, 'Informe a senha atual'),
  nova_senha: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres').max(72),
});

/** Troca a própria senha (paciente ou cliente). Também encerra a senha temporária. */
authRoutes.post('/trocar-senha', autenticar, async (req, res) => {
  const u = usuarioDe(req);
  const { senha_atual, nova_senha } = trocaSenhaSchema.parse(req.body);

  const usuario = await queryOne(
    `SELECT u.senha_hash, u.papel, p.id AS paciente_id
       FROM usuarios u LEFT JOIN pacientes p ON p.usuario_id = u.id
      WHERE u.id = $1 AND u.ativo`,
    [u.id],
  );
  if (!usuario) throw new ErroHttp(401, 'Faça login para continuar');

  if (!(await conferirSenha(senha_atual, usuario.senha_hash))) {
    throw new ErroHttp(400, 'Senha atual incorreta');
  }
  if (senha_atual === nova_senha) {
    throw new ErroHttp(400, 'A nova senha precisa ser diferente da atual');
  }

  await queryOne(
    `UPDATE usuarios SET senha_hash = $2, senha_temporaria_expira_em = NULL WHERE id = $1`,
    [u.id, await gerarHashSenha(nova_senha)],
  );

  // Novo token, já sem a marca de senha temporária
  const token = gerarToken({ id: u.id, papel: usuario.papel, pacienteId: usuario.paciente_id });
  res.json({ mensagem: 'Senha alterada', token });
});

/** Dados de quem está logado (para o app saber o que mostrar). */
authRoutes.get('/me', autenticar, async (req, res) => {
  const u = usuarioDe(req);
  const dados = await queryOne(
    `SELECT u.id, u.email, u.papel, u.foto_perfil,
            (u.senha_temporaria_expira_em IS NOT NULL) AS trocar_senha,
            p.id AS paciente_id, p.nome_completo, p.cpf, p.data_nascimento,
            p.telefone, p.endereco, p.situacao, p.duracao_fisioterapia_min, p.pilates_flexivel,
            p.liberado_pilates, p.liberado_fisioterapia,
            p.nova_avaliacao_bloqueada, p.nova_avaliacao_pedida_em,
            EXISTS (SELECT 1 FROM queixas_pacientes q WHERE q.paciente_id = p.id) AS queixa_registrada
       FROM usuarios u
       LEFT JOIN pacientes p ON p.usuario_id = u.id
      WHERE u.id = $1`,
    [u.id],
  );
  res.json(dados);
});

const perfilSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido').optional(),
  nome_completo: z.string().trim().min(3, 'Informe o nome completo').max(150).optional(),
  cpf: z.string().transform((v) => v.replace(/\D/g, '')).pipe(z.string().length(11, 'CPF deve ter 11 dígitos')).optional(),
  data_nascimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD').optional(),
  telefone: z.string().trim().min(8, 'Telefone inválido').max(20).optional(),
  endereco: z.string().trim().max(255).nullable().optional(),
}).strict();

/** Paciente corrige os próprios dados (a duração da sessão e a situação são da clínica). */
authRoutes.patch('/me', autenticar, somente('PACIENTE'), async (req, res) => {
  const { email, ...paciente } = perfilSchema.parse(req.body);
  const campos = Object.entries(paciente).filter(([, v]) => v !== undefined);
  await transacao(async (c) => {
    if (email) await c.query('UPDATE usuarios SET email = $2 WHERE id = $1', [usuarioDe(req).id, email]);
    if (campos.length) {
      const sets = campos.map(([k], i) => `${k} = $${i + 2}`).join(', ');
      await c.query(`UPDATE pacientes SET ${sets} WHERE id = $1`, [pacienteDe(req), ...campos.map(([, v]) => v)]);
    }
  });
  res.json({ mensagem: 'Dados atualizados' });
});

const fotoSchema = z.object({
  foto: z.string().max(500000, 'Foto grande demais').regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Envie uma imagem JPEG, PNG ou WebP'),
});

/** Foto de perfil (imagem já reduzida pelo app, enviada como data URL). */
authRoutes.put('/me/foto', autenticar, async (req, res) => {
  const { foto } = fotoSchema.parse(req.body);
  await queryOne('UPDATE usuarios SET foto_perfil = $2 WHERE id = $1 RETURNING id', [usuarioDe(req).id, foto]);
  res.json({ mensagem: 'Foto atualizada' });
});

authRoutes.delete('/me/foto', autenticar, async (req, res) => {
  await queryOne('UPDATE usuarios SET foto_perfil = NULL WHERE id = $1 RETURNING id', [usuarioDe(req).id]);
  res.json({ mensagem: 'Foto removida' });
});

/**
 * Paciente não liberado numa avaliação pede à clínica uma nova avaliação
 * (só a clínica libera; avisa a cliente).
 */
authRoutes.post('/pedir-nova-avaliacao', autenticar, somente('PACIENTE'), async (req, res) => {
  await queryOne('SELECT fn_pedir_nova_avaliacao($1)', [pacienteDe(req)]);
  res.json({ pedido_enviado: true });
});
