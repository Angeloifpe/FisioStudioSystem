import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db';
import { naoEncontrado } from '../erros';
import { autenticar, somente, usuarioDe } from '../middlewares/auth';

/**
 * Documentos do paciente (tela Documentos da clínica): evolução da sessão,
 * contratos, termo de consentimento e autorização de foto. Só a clínica.
 * O conteúdo do formulário vai em "dados" (JSON); veja clinica-db/022_documentos.sql.
 */
export const documentosRoutes = Router();
documentosRoutes.use(autenticar, somente('ADMIN'));

const TIPOS = ['EVOLUCAO', 'CONTRATO_REGRAS', 'CONTRATO_DISTRATO', 'TERMO_CONSENTIMENTO', 'AUTORIZACAO_FOTO'] as const;
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use AAAA-MM-DD');
const dadosJson = z.record(z.string(), z.unknown()).refine((d) => JSON.stringify(d).length <= 100_000, 'Documento grande demais');

const CAMPOS_LISTA = `d.id, d.paciente_id, d.tipo, d.status, d.data_documento, d.gerado_em, d.criado_em, d.atualizado_em,
                      p.nome_completo`;

/** Documentos de um paciente (histórico), do mais recente para o mais antigo. Filtros opcionais: tipo e status. */
documentosRoutes.get('/', async (req, res) => {
  const f = z.object({
    paciente_id: z.string().uuid(),
    tipo: z.enum(TIPOS).optional(),
    status: z.enum(['RASCUNHO', 'GERADO']).optional(),
  }).parse(req.query);

  const lista = await query(
    `SELECT ${CAMPOS_LISTA}
       FROM documentos d JOIN pacientes p ON p.id = d.paciente_id
      WHERE d.paciente_id = $1
        AND ($2::tipo_documento IS NULL OR d.tipo = $2)
        AND ($3::status_documento IS NULL OR d.status = $3)
      ORDER BY d.atualizado_em DESC`,
    [f.paciente_id, f.tipo ?? null, f.status ?? null],
  );
  res.json(lista);
});

/** Um documento com o conteúdo completo. */
documentosRoutes.get('/:id', async (req, res) => {
  const doc = await queryOne(
    `SELECT ${CAMPOS_LISTA}, d.dados FROM documentos d JOIN pacientes p ON p.id = d.paciente_id WHERE d.id = $1`,
    [z.string().uuid().parse(req.params.id)],
  );
  if (!doc) throw naoEncontrado('Documento');
  res.json(doc);
});

/** Cria um documento (rascunho, ou já gerado quando gerar = true). */
documentosRoutes.post('/', async (req, res) => {
  const b = z.object({
    paciente_id: z.string().uuid(),
    tipo: z.enum(TIPOS),
    data_documento: data,
    dados: dadosJson,
    gerar: z.boolean().default(false),
  }).parse(req.body);

  const doc = await queryOne(
    `INSERT INTO documentos (paciente_id, tipo, data_documento, dados, criado_por, status, gerado_em)
     SELECT $1, $2, $3, $4, $5,
            CASE WHEN $6 THEN 'GERADO'::status_documento ELSE 'RASCUNHO'::status_documento END,
            CASE WHEN $6 THEN now() END
      WHERE EXISTS (SELECT 1 FROM pacientes WHERE id = $1)
     RETURNING *`,
    [b.paciente_id, b.tipo, b.data_documento, JSON.stringify(b.dados), usuarioDe(req).id, b.gerar],
  );
  if (!doc) throw naoEncontrado('Paciente');
  res.status(201).json(doc);
});

/** Atualiza o conteúdo; com gerar = true marca como gerado (PDF). */
documentosRoutes.put('/:id', async (req, res) => {
  const b = z.object({
    data_documento: data,
    dados: dadosJson,
    gerar: z.boolean().default(false),
  }).parse(req.body);

  const doc = await queryOne(
    `UPDATE documentos
        SET data_documento = $2, dados = $3,
            status = CASE WHEN $4 THEN 'GERADO'::status_documento ELSE status END,
            gerado_em = CASE WHEN $4 THEN now() ELSE gerado_em END
      WHERE id = $1
      RETURNING *`,
    [z.string().uuid().parse(req.params.id), b.data_documento, JSON.stringify(b.dados), b.gerar],
  );
  if (!doc) throw naoEncontrado('Documento');
  res.json(doc);
});

/** Apaga um rascunho (documentos já gerados ficam no histórico). */
documentosRoutes.delete('/:id', async (req, res) => {
  const doc = await queryOne(
    `DELETE FROM documentos WHERE id = $1 AND status = 'RASCUNHO' RETURNING id`,
    [z.string().uuid().parse(req.params.id)],
  );
  if (!doc) throw naoEncontrado('Rascunho');
  res.json({ apagado: true });
});
